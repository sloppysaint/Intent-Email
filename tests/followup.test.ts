import { describe, expect, it } from "vitest";
import { demoEmails } from "../lib/demo/emails";
import { detectJob, companyKey } from "../lib/jobs/detect";
import { mergeDetection, needsFollowUp, quietSince } from "../lib/jobs/merge";
import { canFollowUp, composeFollowUp, contactScore, pickContact } from "../lib/jobs/followup";
import { buildPlainTextMessage } from "../lib/mime";
import type { JobApplication, JobEvent } from "../lib/types";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const apps: JobApplication[] = [];
let n = 0;
for (const e of demoEmails(NOW).sort((a, b) => a.date.localeCompare(b.date))) {
  mergeDetection(apps, e, detectJob(e), { accountId: "demo", newId: () => `a${n++}` });
}
const byKey = (c: string) => apps.find((a) => a.companyKey === companyKey(c))!;

const ev = (over: Partial<JobEvent>): JobEvent => ({
  messageId: "m1", threadId: "t1", date: "2026-11-01T10:00:00Z", stage: "applied", subject: "Thanks for applying",
  fromName: "", fromEmail: "no-reply@hire.lever.co", summary: "", deadline: null, ...over,
});
const app = (events: JobEvent[], over: Partial<JobApplication> = {}): JobApplication => ({
  id: "1", accountId: "a", company: "Acme", companyKey: "acme", role: "Backend Engineer", stage: "applied",
  stageLocked: false, appliedAt: events[events.length - 1].date, lastActivityAt: events[0].date, nextDeadline: null,
  ats: null, notes: "", archived: false, followedUpAt: null, events, ...over,
});

describe("contactScore", () => {
  it("rejects no-reply, job-portal and LinkedIn senders", () => {
    for (const e of ["no-reply@hire.lever.co", "noreply@acme.com", "do-not-reply@acme.com", "notifications@acme.com",
      "jobs-noreply@linkedin.com", "careers@myworkday.com", "not an email"]) {
      expect(contactScore(e), e).toBe(0);
    }
  });
  it("prefers people over team inboxes", () => {
    expect(contactScore("maya.chen@acme.com")).toBe(2);
    expect(contactScore("recruiting@acme.com")).toBe(1);
    expect(contactScore("talent@acme.io")).toBe(1);
  });
});

describe("pickContact", () => {
  it("picks the newest human sender, skipping automated emails", () => {
    const a = app([
      ev({ messageId: "m3", date: "2026-11-20T00:00:00Z", fromEmail: "no-reply@acme.com" }),
      ev({ messageId: "m2", date: "2026-11-10T00:00:00Z", fromEmail: "maya@acme.com", fromName: "Maya Chen" }),
      ev({ messageId: "m1", date: "2026-11-01T00:00:00Z", fromEmail: "recruiting@acme.com" }),
    ]);
    expect(pickContact(a)?.messageId).toBe("m2");
  });
  it("falls back to a team inbox, then to nobody", () => {
    expect(pickContact(app([ev({ fromEmail: "recruiting@acme.com" })]))?.fromEmail).toBe("recruiting@acme.com");
    expect(pickContact(app([ev({})]))).toBeNull();
  });
});

describe("composeFollowUp", () => {
  it("replies in the recruiter's thread with a personal greeting", () => {
    const a = app([ev({ messageId: "m2", threadId: "t9", fromEmail: "maya@acme.com", fromName: "Maya Chen", subject: "Re: Your application" })]);
    const d = composeFollowUp(a, { senderName: "Alex Kim (he/him)", now: NOW })!;
    expect(d.to).toBe("maya@acme.com");
    expect(d.replyTo).toEqual({ messageId: "m2", threadId: "t9", subject: "Re: Your application" });
    expect(d.subject).toBe("Re: Your application"); // no "Re: Re:"
    expect(d.body).toMatch(/^Hi Maya,/);
    expect(d.body).toContain("the Backend Engineer role at Acme");
    expect(d.body.trim()).toMatch(/Best regards,\nAlex Kim$/);
  });

  it("starts a new email and explains why when only no-reply addresses wrote", () => {
    const d = composeFollowUp(app([ev({})]), { now: NOW })!;
    expect(d.to).toBe("");
    expect(d.replyTo).toBeNull();
    expect(d.subject).toBe("Following up on my application for Backend Engineer at Acme");
    expect(d.body).toMatch(/^Hello Acme team,/);
    expect(d.body).toContain("[Your name]");
    expect(d.note).toMatch(/no-reply/);
  });

  it("writes for the stage the application is in", () => {
    const base = [ev({ fromEmail: "maya@acme.com", fromName: "Maya" })];
    expect(composeFollowUp(app(base, { stage: "interview" }), { now: NOW })!.body).toContain("next steps and the timeline for a decision");
    expect(composeFollowUp(app(base, { stage: "assessment" }), { now: NOW })!.body).toContain("following up on the assessment");
    const fb = composeFollowUp(app(base, { stage: "rejected" }), { now: NOW })!;
    expect(fb.kind).toBe("feedback");
    expect(fb.body).toContain("feedback");
    expect(composeFollowUp(app(base, { stage: "offer" }), { now: NOW })).toBeNull();
  });

  it("warns when it's too soon to follow up", () => {
    const recent = app([ev({ fromEmail: "maya@acme.com", date: new Date(NOW - 2 * 86400e3).toISOString() })]);
    expect(composeFollowUp(recent, { now: NOW })!.note).toMatch(/2 days ago/);
  });

  it("drafts something useful for every open demo application", () => {
    for (const a of apps.filter((x) => canFollowUp(x))) {
      const d = composeFollowUp(a, { senderName: "Alex", now: NOW })!;
      expect(d.subject.length, a.company).toBeGreaterThan(5);
      expect(d.body).toContain(a.company);
      if (d.to) expect(contactScore(d.to)).toBeGreaterThan(0);
    }
    // Kestrel AI has a human recruiter in the thread: the draft goes to them
    expect(composeFollowUp(byKey("Kestrel AI"), { now: NOW })!.to).not.toBe("");
  });
});

describe("follow-up snooze", () => {
  it("a follow-up resets the no-reply clock", () => {
    const stale = byKey("Halcyon Games");
    expect(needsFollowUp(stale, NOW)).toBe(true);
    const followed = { ...stale, followedUpAt: new Date(NOW - 86400e3).toISOString() };
    expect(quietSince(followed)).toBe(followed.followedUpAt);
    expect(needsFollowUp(followed, NOW)).toBe(false);
    expect(needsFollowUp(followed, NOW + 30 * 86400e3)).toBe(true);
  });
});

describe("buildPlainTextMessage", () => {
  const decode = (raw: string) => Buffer.from(raw, "base64url").toString("utf8");

  it("builds a threaded reply with encoded headers and body", () => {
    const raw = decode(buildPlainTextMessage({
      to: "maya@acme.com", subject: "Re: Café interview ✓", body: "Hi Maya,\n\nThanks — talk soon.",
      inReplyTo: "<abc@mail.acme.com>", references: "<root@mail.acme.com>",
    }));
    const [head, body] = raw.split("\r\n\r\n");
    expect(head).toContain("To: maya@acme.com");
    expect(head).toMatch(/Subject: =\?UTF-8\?B\?.+\?=/);
    expect(head).toContain("In-Reply-To: <abc@mail.acme.com>");
    expect(head).toContain("References: <root@mail.acme.com> <abc@mail.acme.com>");
    expect(Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8")).toBe("Hi Maya,\r\n\r\nThanks — talk soon.");
  });

  it("refuses header injection", () => {
    expect(() => buildPlainTextMessage({ to: "a@b.com\r\nBcc: x@y.com", subject: "s", body: "b" })).toThrow();
    const raw = decode(buildPlainTextMessage({ to: "", subject: "hi\r\nBcc: x@y.com", body: "b" }));
    expect(raw.split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/m);
    expect(raw).not.toContain("To:");
  });
});

describe("follow-up window", () => {
  it("stops nudging after GIVE_UP_DAYS of silence", () => {
    const a = app([ev({ date: new Date(NOW - 30 * 86400e3).toISOString() })]);
    expect(needsFollowUp(a, NOW)).toBe(true);
    expect(needsFollowUp(a, NOW + 40 * 86400e3)).toBe(false);
  });
});
