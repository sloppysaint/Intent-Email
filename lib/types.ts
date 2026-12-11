// Shared types used by both the server (API routes) and the client (UI, demo mode).

export type Intent =
  | "job"
  | "urgent"
  | "meeting"
  | "request"
  | "update"
  | "promotion"
  | "social"
  | "personal"
  | "info"
  | "primary"
  | "other";

export const INTENTS: Intent[] = [
  "job",
  "urgent",
  "meeting",
  "request",
  "personal",
  "primary",
  "update",
  "info",
  "social",
  "promotion",
  "other",
];

export type JobStage = "applied" | "assessment" | "interview" | "offer" | "rejected";

export const JOB_STAGES: JobStage[] = ["applied", "assessment", "interview", "offer", "rejected"];

/** A Gmail message reduced to the fields the classifiers need. */
export interface RawEmail {
  id: string;
  threadId: string;
  from: string; // full header, e.g. `Stripe Recruiting <no-reply@greenhouse.io>`
  fromName: string;
  fromEmail: string;
  to?: string;
  subject: string;
  date: string; // ISO
  snippet: string;
  bodyText: string;
  labelIds: string[];
  listUnsubscribe?: string;
  hasCalendarInvite?: boolean;
}

export interface JobDetection {
  isJob: boolean;
  stage: JobStage | null;
  confidence: number; // 0..1
  company: string | null;
  role: string | null;
  deadline: string | null; // ISO
  ats: string | null;
  reasons: string[];
  summary?: string | null;
  nextStep?: string | null;
  source: "rules" | "ai";
}

export interface IntentResult {
  intent: Intent;
  reasons: string[];
  source: "rules" | "ai";
}

export interface EmailListItem {
  id: string;
  threadId: string;
  fromName: string;
  fromEmail: string;
  subject: string;
  snippet: string;
  date: string;
  unread: boolean;
  starred: boolean;
  intent: Intent;
  intentReasons: string[];
  summary: string;
  job: Pick<JobDetection, "stage" | "company" | "role"> | null;
}

export interface EmailDetail extends EmailListItem {
  to?: string;
  bodyHtml: string | null;
  bodyText: string;
  aiSummary: string | null;
  aiAvailable: boolean;
}

export interface JobEvent {
  messageId: string;
  threadId: string;
  date: string;
  stage: JobStage | null;
  subject: string;
  fromName: string;
  fromEmail: string;
  summary: string;
  deadline: string | null;
}

export interface JobApplication {
  id: string;
  accountId: string;
  company: string;
  companyKey: string;
  role: string | null;
  stage: JobStage;
  stageLocked: boolean;
  appliedAt: string;
  lastActivityAt: string;
  nextDeadline: string | null;
  ats: string | null;
  notes: string;
  archived: boolean;
  /** When the user last drafted a follow-up from the app (snoozes the follow-up nudge). */
  followedUpAt: string | null;
  events: JobEvent[];
}

export interface AccountSummary {
  _id: string;
  email: string;
  name: string;
  image?: string;
  needsReauth?: boolean;
}

export type EmailAction = "markRead" | "markUnread" | "star" | "unstar" | "archive" | "delete";

export interface SyncResult {
  scanned: number;
  jobEmails: number;
  created: number;
  updated: number;
  /** Applications removed because improved rules no longer see them as job emails. */
  removed?: number;
  /** More emails are left to check; syncing again continues where this one stopped. */
  incomplete?: boolean;
  aiUsed: boolean;
}
