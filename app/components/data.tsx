"use client";

// One interface, two implementations:
//  - live: talks to the Next.js API (real Gmail)
//  - demo: runs the same detector + merge logic in the browser on fixture emails
// Every page is written against `DataSource`, so /demo is the real UI, not a mock-up.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  AccountSummary, EmailAction, EmailDetail, EmailListItem, JobApplication, RawEmail, SyncResult,
} from "@/lib/types";
import { detectJob } from "@/lib/jobs/detect";
import { mergeDetection, recompute } from "@/lib/jobs/merge";
import { classifyIntent } from "@/lib/classify";
import { extractiveSummary } from "@/lib/text";
import { DEMO_ACCOUNT, demoEmails } from "@/lib/demo/emails";

export class ApiError extends Error {
  constructor(public status: number, message: string, public requiresReauth = false) {
    super(message);
  }
}

export type JobPatch = Partial<Pick<JobApplication, "stage" | "stageLocked" | "notes" | "archived" | "company" | "role">>;

export interface FollowUpRequest {
  to: string;
  subject: string;
  body: string;
  replyToMessageId: string | null;
}

export interface DataSource {
  mode: "live" | "demo";
  base: string;
  accounts(): Promise<AccountSummary[]>;
  emails(accountId: string, opts?: { pageToken?: string | null; q?: string }): Promise<{ emails: EmailListItem[]; nextPageToken: string | null }>;
  email(accountId: string, id: string, ai?: boolean): Promise<EmailDetail>;
  act(accountId: string, id: string, action: EmailAction): Promise<void>;
  jobs(accountId: string): Promise<{ jobs: JobApplication[]; lastSyncedAt: string | null }>;
  sync(accountId: string): Promise<SyncResult>;
  updateJob(id: string, patch: JobPatch): Promise<JobApplication>;
  deleteJob(id: string): Promise<void>;
  /** Saves a follow-up as a Gmail draft (never sends it). `draftUrl` is null in the demo. */
  draftFollowUp(id: string, req: FollowUpRequest): Promise<{ job: JobApplication; draftUrl: string | null }>;
  removeAccount(id: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Live
// ---------------------------------------------------------------------------

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`, !!data.requiresReauth);
  return data as T;
}

export const liveSource: DataSource = {
  mode: "live",
  base: "/dashboard",
  accounts: () => api("/api/accounts"),
  emails: (accountId, opts = {}) => {
    const p = new URLSearchParams({ accountId });
    if (opts.pageToken) p.set("pageToken", opts.pageToken);
    if (opts.q) p.set("q", opts.q);
    return api(`/api/emails?${p}`);
  },
  email: (accountId, id, ai) => api(`/api/emails/${id}?accountId=${accountId}${ai ? "&ai=1" : ""}`),
  act: async (accountId, id, action) => {
    await api(`/api/emails/${id}`, { method: "POST", body: JSON.stringify({ accountId, action }) });
  },
  jobs: (accountId) => api(`/api/jobs?accountId=${accountId}`),
  sync: (accountId) => api("/api/jobs/sync", { method: "POST", body: JSON.stringify({ accountId }) }),
  updateJob: (id, patch) => api(`/api/jobs/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteJob: async (id) => {
    await api(`/api/jobs/${id}`, { method: "DELETE" });
  },
  draftFollowUp: (id, req) => api(`/api/jobs/${id}/follow-up`, { method: "POST", body: JSON.stringify(req) }),
  removeAccount: async (id) => {
    await api(`/api/accounts?id=${id}`, { method: "DELETE" });
  },
};

// ---------------------------------------------------------------------------
// Demo (in-memory, resets on reload)
// ---------------------------------------------------------------------------

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function createDemoSource(): DataSource {
  let mail: RawEmail[] = demoEmails();
  let apps: JobApplication[] = [];
  let lastSyncedAt: string | null = null;
  let n = 0;

  const analyse = (e: RawEmail) => {
    const job = detectJob(e);
    return { job, intent: classifyIntent(e, job) };
  };
  const toItem = (e: RawEmail): EmailListItem => {
    const { job, intent } = analyse(e);
    return {
      id: e.id, threadId: e.threadId, fromName: e.fromName, fromEmail: e.fromEmail, subject: e.subject,
      snippet: e.snippet, date: e.date, unread: e.labelIds.includes("UNREAD"), starred: e.labelIds.includes("STARRED"),
      intent: intent.intent, intentReasons: intent.reasons, summary: extractiveSummary(e.bodyText),
      job: job.isJob ? { stage: job.stage, company: job.company, role: job.role } : null,
    };
  };
  const runSync = () => {
    let created = 0, jobEmails = 0;
    const before = apps.length;
    for (const e of [...mail].sort((a, b) => a.date.localeCompare(b.date))) {
      const det = detectJob(e);
      if (!det.isJob) continue;
      jobEmails++;
      const r = mergeDetection(apps, e, det, { accountId: DEMO_ACCOUNT._id, newId: () => `demo-app-${n++}` });
      if (r?.created) created++;
    }
    lastSyncedAt = new Date().toISOString();
    return { scanned: mail.length, jobEmails, created, updated: Math.max(0, apps.length - before - created), aiUsed: false };
  };
  runSync(); // the demo starts with a populated board

  const setLabel = (id: string, label: string, on: boolean) => {
    mail = mail.map((e) =>
      e.id !== id ? e : { ...e, labelIds: on ? [...new Set([...e.labelIds, label])] : e.labelIds.filter((l) => l !== label) }
    );
  };

  return {
    mode: "demo",
    base: "/demo",
    accounts: async () => [DEMO_ACCOUNT],
    emails: async (_a, opts = {}) => {
      await wait(250);
      const q = opts.q?.toLowerCase();
      const list = mail
        .filter((e) => e.labelIds.includes("INBOX"))
        .filter((e) => !q || `${e.subject} ${e.fromName} ${e.bodyText}`.toLowerCase().includes(q));
      return { emails: list.map(toItem), nextPageToken: null };
    },
    email: async (_a, id, ai) => {
      await wait(ai ? 600 : 120);
      const e = mail.find((m) => m.id === id);
      if (!e) throw new ApiError(404, "Email not found");
      return {
        ...toItem(e), to: e.to, bodyHtml: null, bodyText: e.bodyText,
        aiSummary: null, aiAvailable: false,
      };
    },
    act: async (_a, id, action) => {
      await wait(120);
      if (action === "archive") setLabel(id, "INBOX", false);
      else if (action === "delete") mail = mail.filter((e) => e.id !== id);
      else if (action === "star" || action === "unstar") setLabel(id, "STARRED", action === "star");
      else setLabel(id, "UNREAD", action === "markUnread");
    },
    jobs: async () => {
      await wait(200);
      return { jobs: apps.map((a) => recompute(a)), lastSyncedAt };
    },
    sync: async () => {
      await wait(1400);
      return runSync();
    },
    updateJob: async (id, patch) => {
      const i = apps.findIndex((a) => a.id === id);
      if (i < 0) throw new ApiError(404, "Not found");
      let next = { ...apps[i], ...patch };
      if (patch.stage) next.stageLocked = true;
      if (patch.stageLocked === false) next = recompute({ ...next, stageLocked: false });
      apps[i] = next;
      return next;
    },
    deleteJob: async (id) => {
      apps = apps.filter((a) => a.id !== id);
    },
    draftFollowUp: async (id) => {
      await wait(700);
      const i = apps.findIndex((a) => a.id === id);
      if (i < 0) throw new ApiError(404, "Not found");
      apps[i] = { ...apps[i], followedUpAt: new Date().toISOString() };
      return { job: apps[i], draftUrl: null };
    },
    removeAccount: async () => {
      throw new ApiError(400, "Not available in the demo");
    },
  };
}

// ---------------------------------------------------------------------------
// Context: data source + the currently selected Gmail account
// ---------------------------------------------------------------------------

interface Ctx {
  source: DataSource;
  accounts: AccountSummary[];
  account: AccountSummary | null;
  accountsLoading: boolean;
  setAccountId(id: string): void;
  reloadAccounts(): Promise<void>;
}

const DataContext = createContext<Ctx | null>(null);

export function DataProvider({ mode, children }: { mode: "live" | "demo"; children: ReactNode }) {
  const source = useMemo(() => (mode === "demo" ? createDemoSource() : liveSource), [mode]);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [accountId, setAccountIdState] = useState<string | null>(null);
  const [accountsLoading, setLoading] = useState(true);

  const reloadAccounts = useCallback(async () => {
    try {
      const list = await source.accounts();
      setAccounts(list);
      setAccountIdState((cur) => {
        const saved = cur ?? (typeof window !== "undefined" ? localStorage.getItem("ie:account") : null);
        return list.find((a) => a._id === saved)?._id ?? list[0]?._id ?? null;
      });
    } finally {
      setLoading(false);
    }
  }, [source]);

  useEffect(() => {
    reloadAccounts().catch(() => {});
  }, [reloadAccounts]);

  const setAccountId = useCallback((id: string) => {
    setAccountIdState(id);
    localStorage.setItem("ie:account", id);
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      source,
      accounts,
      account: accounts.find((a) => a._id === accountId) ?? null,
      accountsLoading,
      setAccountId,
      reloadAccounts,
    }),
    [source, accounts, accountId, accountsLoading, setAccountId, reloadAccounts]
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): Ctx {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used inside <DataProvider>");
  return ctx;
}
