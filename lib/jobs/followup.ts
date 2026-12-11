// Writes follow-up emails for tracked applications. Pure and rule-based (no AI key needed):
// shared by the API route, the in-browser demo and the tests.

import type { JobApplication, JobEvent } from "../types";
import { domainOf } from "../text";
import { atsFor } from "./detect";
import { daysSince, quietSince } from "./merge";

export type FollowUpKind = "check-in" | "feedback";

export interface FollowUpDraft {
  kind: FollowUpKind;
  to: string;
  toName: string | null;
  subject: string;
  body: string;
  /** The email this replies to, so the draft lands in the same Gmail thread. */
  replyTo: { messageId: string; threadId: string; subject: string } | null;
  /** Shown to the user when something needs their attention (e.g. no address found). */
  note: string | null;
}

const NO_REPLY = /(^|[._+-])(no-?reply|do-?not-?reply|donotreply|notifications?|alerts?|mailer|bounces?|automated|system)([._+-]|@)/i;
const TEAM_INBOX = /^(recruit(ing|ment|er|ers)?|talent|careers?|jobs?|hiring|hr|people|apply|applications?)@/i;

/** How useful an address is as a follow-up recipient: 2 = a person, 1 = a team inbox, 0 = unusable. */
export function contactScore(email: string): 0 | 1 | 2 {
  const e = email.toLowerCase().trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(e)) return 0;
  if (NO_REPLY.test(e) || atsFor(e) || /linkedin\.com$/.test(domainOf(e))) return 0;
  return TEAM_INBOX.test(e) ? 1 : 2;
}

/** The best person to follow up with: the most recent human sender, else a recruiting inbox. */
export function pickContact(app: JobApplication): JobEvent | null {
  const newestFirst = [...app.events].sort((a, b) => b.date.localeCompare(a.date));
  return newestFirst.find((e) => contactScore(e.fromEmail) === 2) ?? newestFirst.find((e) => contactScore(e.fromEmail) === 1) ?? null;
}

export function canFollowUp(app: JobApplication): FollowUpKind | null {
  if (app.stage === "rejected") return "feedback";
  if (app.stage === "applied" || app.stage === "assessment" || app.stage === "interview") return "check-in";
  return null;
}

const firstName = (name: string | null | undefined) => {
  const first = (name || "").trim().split(/\s+/)[0] || "";
  // "Acme Recruiting" or "Talent Team" are not people
  return /^(the|team|talent|recruiting|hiring|careers?|hr)$/i.test(first) ? "" : first;
};

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

export function composeFollowUp(
  app: JobApplication,
  opts: { senderName?: string | null; now?: number } = {}
): FollowUpDraft | null {
  const kind = canFollowUp(app);
  if (!kind) return null;
  const now = opts.now ?? Date.now();

  const contact = pickContact(app);
  const person = contact && contactScore(contact.fromEmail) === 2 ? firstName(contact.fromName) : "";
  const greeting = person ? `Hi ${person},` : `Hello ${app.company} team,`;
  const role = app.role ? `the ${app.role} role` : "the open role";
  const roleTitle = app.role ?? "the role";
  const sender = (opts.senderName || "").replace(/\s*\([^)]*\)/g, "").trim(); // "Alex (demo)" → "Alex"
  const signOff = `Best regards,\n${sender || "[Your name]"}`;
  const quietDays = daysSince(quietSince(app), now);

  let lines: string[];
  if (kind === "feedback") {
    lines = [
      `Thank you for letting me know about your decision on ${role}. I appreciated the chance to learn more about ${app.company}.`,
      `If you have a moment, I'd be grateful for any feedback on my application${app.events.some((e) => e.stage === "interview") ? " or interviews" : ""}. It would help me a lot as I continue my search.`,
      `I'd also be glad to be considered for future openings that fit my background.`,
    ];
  } else if (app.stage === "interview") {
    lines = [
      `Thank you again for taking the time to speak with me about ${role}. I enjoyed learning more about the team and the work at ${app.company}.`,
      `I wanted to check in on the next steps and the timeline for a decision. I'm still very excited about the opportunity, and happy to share anything else that would help.`,
    ];
  } else if (app.stage === "assessment") {
    lines = [
      `I'm following up on the assessment for ${role} at ${app.company}.`,
      `Could you let me know whether you need anything else from me, and what the next steps and timeline look like? I'm still very interested in the position.`,
    ];
  } else {
    lines = [
      `I applied for ${role} at ${app.company} on ${longDate(app.appliedAt)} and wanted to check in on the status of my application.`,
      `I'm still very interested in the position and would be glad to share anything else that would help with the review.`,
    ];
  }

  const body = [greeting, ...lines, signOff].join("\n\n") + "\n";

  if (!contact) {
    return {
      kind,
      to: "",
      toName: null,
      subject: kind === "feedback"
        ? `Feedback on my application for ${roleTitle} at ${app.company}`
        : `Following up on my application for ${roleTitle} at ${app.company}`,
      body,
      replyTo: null,
      note: "Every email so far came from a no-reply or job-portal address. Add a recruiter's email, or find one on the company's careers page or LinkedIn.",
    };
  }

  const baseSubject = contact.subject.replace(/^((re|fwd?|aw)\s*:\s*)+/i, "").trim();
  return {
    kind,
    to: contact.fromEmail,
    toName: contact.fromName || null,
    subject: `Re: ${baseSubject}`,
    body,
    replyTo: { messageId: contact.messageId, threadId: contact.threadId, subject: contact.subject },
    note: quietDays < 5 && kind === "check-in"
      ? `Their last email was only ${quietDays === 0 ? "today" : `${quietDays} day${quietDays === 1 ? "" : "s"} ago`}. Most recruiters expect about a week before a follow-up.`
      : null,
  };
}
