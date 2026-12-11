// Groups individual job emails into applications and derives each application's stage.
// Pure functions: shared by the server sync and the in-browser demo.

import type { JobApplication, JobDetection, JobEvent, JobStage, RawEmail } from "../types";
import { extractiveSummary } from "../text";
import { companyKey } from "./detect";

const RANK: Record<JobStage, number> = { applied: 1, assessment: 2, interview: 3, offer: 4, rejected: 5 };

const STAGE_SENTENCE: Record<JobStage, string> = {
  applied: "Application confirmed.",
  assessment: "Assessment requested.",
  interview: "Interview step.",
  offer: "Offer received.",
  rejected: "Application declined.",
};

export function toEvent(email: RawEmail, det: JobDetection): JobEvent {
  return {
    messageId: email.id,
    threadId: email.threadId,
    date: email.date,
    stage: det.stage,
    subject: email.subject,
    fromName: email.fromName,
    fromEmail: email.fromEmail,
    summary: det.summary || `${det.stage ? STAGE_SENTENCE[det.stage] + " " : ""}${extractiveSummary(email.bodyText, 180)}`,
    deadline: det.deadline,
  };
}

/** Stage = furthest stage reached, except that a later rejection (or a later re-engagement) wins. */
export function deriveStage(events: JobEvent[]): JobStage {
  let stage: JobStage = "applied";
  for (const ev of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!ev.stage) continue;
    if (ev.stage === "rejected") stage = "rejected";
    else if (stage === "rejected") stage = ev.stage; // re-engaged after a rejection
    else if (RANK[ev.stage] > RANK[stage]) stage = ev.stage;
  }
  return stage;
}

export function recompute(app: JobApplication, now = Date.now()): JobApplication {
  const events = [...app.events].sort((a, b) => b.date.localeCompare(a.date)); // newest first
  const upcoming = events
    .map((e) => e.deadline)
    .filter((d): d is string => !!d && new Date(d).getTime() > now - 86400e3)
    .sort();
  return {
    ...app,
    events,
    stage: app.stageLocked ? app.stage : deriveStage(events),
    appliedAt: events[events.length - 1]?.date ?? app.appliedAt,
    lastActivityAt: events[0]?.date ?? app.lastActivityAt,
    nextDeadline: upcoming[0] ?? null,
  };
}

function rolesCompatible(a: string | null, b: string | null): boolean {
  if (!a || !b) return true;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const x = norm(a), y = norm(b);
  return x === y || x.includes(y) || y.includes(x);
}

/**
 * Adds a detected job email to the list of applications, creating one if needed.
 * Matching order: same Gmail thread → same company with a compatible role.
 * Returns the id of the application that received the event (or null if skipped).
 */
export function mergeDetection(
  apps: JobApplication[],
  email: RawEmail,
  det: JobDetection,
  ctx: { accountId: string; newId: () => string }
): { app: JobApplication; created: boolean } | null {
  if (!det.isJob) return null;
  const event = toEvent(email, det);

  let app = apps.find((a) => a.events.some((e) => e.threadId === email.threadId));
  if (!app && det.company) {
    const key = companyKey(det.company);
    const candidates = apps
      .filter((a) => a.companyKey === key && rolesCompatible(a.role, det.role))
      .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
    app = candidates[0];
  }

  if (app) {
    if (app.events.some((e) => e.messageId === event.messageId)) return { app, created: false };
    const updated = recompute({
      ...app,
      role: app.role || det.role,
      ats: app.ats || det.ats,
      events: [...app.events, event],
    });
    apps[apps.indexOf(app)] = updated;
    return { app: updated, created: false };
  }

  // Can't attribute an email to an application without knowing the company.
  if (!det.company) return null;

  const fresh = recompute({
    id: ctx.newId(),
    accountId: ctx.accountId,
    company: det.company,
    companyKey: companyKey(det.company),
    role: det.role,
    stage: det.stage || "applied",
    stageLocked: false,
    appliedAt: email.date,
    lastActivityAt: email.date,
    nextDeadline: null,
    ats: det.ats,
    notes: "",
    archived: false,
    followedUpAt: null,
    events: [event],
  });
  apps.push(fresh);
  return { app: fresh, created: true };
}

// ---------------------------------------------------------------------------
// Derived signals used by the UI
// ---------------------------------------------------------------------------

export const FOLLOW_UP_DAYS: Partial<Record<JobStage, number>> = { applied: 21, assessment: 10, interview: 7 };
/** After this long without a reply a nudge rarely helps, so the reminder stops. */
export const GIVE_UP_DAYS = 60;

export function daysSince(iso: string, now = Date.now()): number {
  return Math.floor((now - new Date(iso).getTime()) / 86400e3);
}

/** When the application last moved: the latest email, or the user's own follow-up if that's newer. */
export function quietSince(app: Pick<JobApplication, "lastActivityAt" | "followedUpAt">): string {
  return app.followedUpAt && app.followedUpAt > app.lastActivityAt ? app.followedUpAt : app.lastActivityAt;
}

/** No word from the company for a while on an application that is still open. */
export function needsFollowUp(app: JobApplication, now = Date.now()): boolean {
  const limit = FOLLOW_UP_DAYS[app.stage];
  if (app.archived || limit === undefined) return false;
  const quiet = daysSince(quietSince(app), now);
  return quiet >= limit && quiet < GIVE_UP_DAYS;
}

export function pipelineStats(apps: JobApplication[], now = Date.now()) {
  const active = apps.filter((a) => !a.archived);
  const count = (s: JobStage) => active.filter((a) => a.stage === s).length;
  const heardBack = active.filter((a) => a.events.some((e) => e.stage && e.stage !== "applied")).length;
  return {
    total: active.length,
    open: active.filter((a) => a.stage !== "rejected" && a.stage !== "offer").length,
    interviews: count("interview"),
    offers: count("offer"),
    responseRate: active.length ? Math.round((heardBack / active.length) * 100) : 0,
    followUps: active.filter((a) => needsFollowUp(a, now)).length,
  };
}
