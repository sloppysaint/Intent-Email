import "server-only";
import { EmailInsightModel } from "@/models/EmailInsight";
import { JobApplicationModel, toJobDTO } from "@/models/JobApplication";
import { AccountModel } from "@/models/Account";
import type { EmailListItem, JobApplication, JobDetection, RawEmail, SyncResult } from "./types";
import { classifyIntent } from "./classify";
import { detectJob, jobSearchQuery } from "./jobs/detect";
import { mergeDetection } from "./jobs/merge";
import { refineJob } from "./jobs/refine";
import { llmAvailable } from "./llm";
import { extractiveSummary } from "./text";
import { getMessages, listMessageIds } from "./gmail";
import mongoose from "mongoose";

// Bump when rules change so cached results are recomputed.
export const RULES_VERSION = 3;

interface Insight {
  intent: EmailListItem["intent"];
  intentReasons: string[];
  summary: string;
  aiSummary?: string | null;
  job: JobDetection | null;
}

async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

/**
 * Returns the cached insight for each email, computing (and caching) missing ones.
 * With `refineJobs`, likely job emails are double-checked by the LLM when one is configured.
 */
export async function getInsights(accountId: string, emails: RawEmail[], opts: { refineJobs?: boolean } = {}) {
  const cached = await EmailInsightModel.find({
    accountId,
    messageId: { $in: emails.map((e) => e.id) },
    $or: [{ rulesVersion: RULES_VERSION }, { dismissed: true }],
  }).lean<(Insight & { messageId: string })[]>();
  const byId = new Map<string, Insight>(cached.map((c) => [c.messageId, c]));

  const missing = emails.filter((e) => !byId.has(e.id));
  const useAI = opts.refineJobs && llmAvailable();
  let aiUsed = false;

  await runPool(missing, 3, async (email) => {
    let job: JobDetection | null = detectJob(email);
    // Only spend an LLM call when the rules are unsure: ambiguous hiring emails,
    // or job emails where the company/role couldn't be extracted.
    const unsure = job.isJob
      ? !job.company || !job.role || job.confidence < 0.8
      : job.reasons[0]?.startsWith("Hiring-related");
    if (useAI && unsure) {
      job = await refineJob(email, job);
      if (job.source === "ai") aiUsed = true;
    }
    const intent = classifyIntent(email, job);
    byId.set(email.id, {
      intent: intent.intent,
      intentReasons: intent.reasons,
      summary: extractiveSummary(email.bodyText || email.snippet),
      job: job.isJob ? job : null,
    });
  });

  if (missing.length) {
    await EmailInsightModel.bulkWrite(
      missing.map((e) => ({
        updateOne: {
          filter: { accountId, messageId: e.id },
          update: { $set: { ...byId.get(e.id)!, rulesVersion: RULES_VERSION } },
          upsert: true,
        },
      })),
      { ordered: false }
    );
  }
  return { insights: byId, aiUsed };
}

export function toListItem(e: RawEmail, ins: Insight): EmailListItem {
  return {
    id: e.id,
    threadId: e.threadId,
    fromName: e.fromName,
    fromEmail: e.fromEmail,
    subject: e.subject,
    snippet: e.snippet,
    date: e.date,
    unread: e.labelIds.includes("UNREAD"),
    starred: e.labelIds.includes("STARRED"),
    intent: ins.intent,
    intentReasons: ins.intentReasons,
    summary: ins.aiSummary || ins.summary,
    job: ins.job ? { stage: ins.job.stage, company: ins.job.company, role: ins.job.role } : null,
  };
}

// ---------------------------------------------------------------------------
// Job sync
// ---------------------------------------------------------------------------

const MAX_SYNC_MESSAGES = 300;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncJobs(userId: string, account: any, days: number): Promise<SyncResult> {
  const accountId = String(account._id);

  // 1. Narrow the mailbox with a Gmail search, then page through results.
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await listMessageIds(account, { q: jobSearchQuery(days), pageToken, maxResults: 100 });
    ids.push(...page.ids);
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < MAX_SYNC_MESSAGES);

  // 2. Skip messages already on an application, and messages already known not to be job emails.
  const existingDocs = await JobApplicationModel.find({ userId, accountId });
  const apps: JobApplication[] = existingDocs.map(toJobDTO);
  const before = new Map(apps.map((a) => [a.id, JSON.stringify(a)]));
  const onBoard = new Set(apps.flatMap((a) => a.events.map((e) => e.messageId)));
  const known = new Map(
    (await EmailInsightModel.find({ accountId, messageId: { $in: ids }, $or: [{ rulesVersion: RULES_VERSION }, { dismissed: true }] }, { messageId: 1, job: 1 })
      .lean<{ messageId: string; job: JobDetection | null }[]>())
      .map((d) => [d.messageId, d.job])
  );
  const toFetch = ids.filter((id) => !onBoard.has(id) && (!known.has(id) || known.get(id)));
  const fresh = await getMessages(account, toFetch);
  const { insights, aiUsed } = await getInsights(accountId, fresh, { refineJobs: true });

  // 3. Merge job emails (oldest first) into the existing applications.
  let created = 0;
  let jobEmails = 0;

  for (const email of [...fresh].sort((a, b) => a.date.localeCompare(b.date))) {
    const det = insights.get(email.id)?.job;
    if (!det?.isJob) continue;
    jobEmails++;
    const res = mergeDetection(apps, email, det, { accountId, newId: () => new mongoose.Types.ObjectId().toString() });
    if (res?.created) created++;
  }

  const changed = apps.filter((a) => before.get(a.id) !== JSON.stringify(a));
  if (changed.length) {
    await JobApplicationModel.bulkWrite(
      changed.map(({ id, ...rest }) => ({
        updateOne: {
          filter: { _id: id, userId },
          update: { $set: { ...rest, userId } },
          upsert: true,
        },
      }))
    );
  }
  await AccountModel.updateOne({ _id: account._id }, { $set: { jobsLastSyncedAt: new Date() } });

  return { scanned: ids.length, jobEmails, created, updated: changed.length - created, aiUsed };
}
