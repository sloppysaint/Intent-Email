import { describe, expect, it } from "vitest";
import { demoEmails } from "../lib/demo/emails";
import { detectJob } from "../lib/jobs/detect";
import { mergeDetection } from "../lib/jobs/merge";
import { channelOf, computeAnalytics, furthestStage, gotReply, outcomeOf, replyDays } from "../lib/jobs/analytics";
import type { JobApplication, JobEvent } from "../lib/types";

const NOW = Date.parse("2026-12-11T12:00:00Z");

function demoApps(): JobApplication[] {
  const apps: JobApplication[] = [];
  let n = 0;
  for (const e of demoEmails(NOW).sort((a, b) => a.date.localeCompare(b.date))) {
    mergeDetection(apps, e, detectJob(e), { accountId: "demo", newId: () => `a${n++}` });
  }
  return apps;
}

const ev = (stage: JobEvent["stage"], date: string, fromEmail = "x@company.example"): JobEvent => ({
  messageId: date + stage, threadId: "t", date, stage, subject: "", fromName: "", fromEmail, summary: "", deadline: null,
});
const app = (events: JobEvent[], extra: Partial<JobApplication> = {}): JobApplication => ({
  id: "1", accountId: "a", company: "C", companyKey: "c", role: null, stage: "applied", stageLocked: false,
  appliedAt: events[0].date, lastActivityAt: events[events.length - 1].date, nextDeadline: null, ats: null,
  notes: "", archived: false, followedUpAt: null, events, ...extra,
});

describe("per-application facts", () => {
  it("furthest stage ignores the final rejection", () => {
    const a = app([ev("applied", "2026-01-01"), ev("interview", "2026-01-05"), ev("rejected", "2026-01-09")], { stage: "rejected" });
    expect(furthestStage(a)).toBe("interview");
    expect(gotReply(a)).toBe(true);
  });

  it("reply time is measured from the application email", () => {
    const a = app([ev("applied", "2026-01-01T00:00:00Z"), ev("rejected", "2026-01-08T00:00:00Z")]);
    expect(replyDays(a)).toBe(7);
  });

  it("reply time is unknown when the first email is already a reply", () => {
    expect(replyDays(app([ev("interview", "2026-01-01")]))).toBeNull();
  });

  it("no reply after 21 days counts as ghosted", () => {
    const old = app([ev("applied", "2026-11-01T00:00:00Z")]);
    const recent = app([ev("applied", "2026-12-05T00:00:00Z")]);
    expect(outcomeOf(old, NOW)).toBe("noReply");
    expect(outcomeOf(recent, NOW)).toBe("waiting");
  });

  it("channel comes from the first email's sender", () => {
    expect(channelOf(app([ev("applied", "2026-01-01", "jobs-noreply@linkedin.com")]))).toBe("LinkedIn");
    expect(channelOf(app([ev("applied", "2026-01-01", "no-reply@hire.lever.co")]))).toBe("Company careers site");
    expect(channelOf(app([ev("applied", "2026-01-01", "maya@company.example")]))).toBe("Direct / referral");
    expect(channelOf(app([ev("assessment", "2026-01-01", "no-reply@codility.com")]))).toBe("Unknown");
  });
});

describe("computeAnalytics on the demo inbox", () => {
  const a = computeAnalytics(demoApps(), NOW);

  it("funnel is monotonic and starts with every application", () => {
    expect(a.funnel[0].count).toBe(a.total);
    for (let i = 1; i < a.funnel.length; i++) expect(a.funnel[i].count).toBeLessThanOrEqual(a.funnel[i - 1].count);
  });

  it("outcomes account for every application", () => {
    expect(a.outcomes.reduce((s, o) => s + o.count, 0)).toBe(a.total);
  });

  it("finds the referral > LinkedIn story the demo data tells", () => {
    const li = a.channels.find((c) => c.channel === "LinkedIn")!;
    const ref = a.channels.find((c) => c.channel === "Direct / referral")!;
    expect(li.replyRate).toBeLessThan(20);
    expect(ref.replyRate).toBeGreaterThan(60);
    expect(a.insights[0].title).toContain("Direct / referral");
  });

  it("reply-time buckets hold every timed reply", () => {
    expect(a.replyBuckets.reduce((s, b) => s + b.count, 0)).toBe(a.timedReplies);
    expect(a.medianReplyDays).not.toBeNull();
  });

  it("weekly activity covers 12 weeks ending with the current week", () => {
    expect(a.weeks).toHaveLength(12);
    expect(a.weeks[11].current).toBe(true);
  });

  it("says nothing when there's too little data", () => {
    expect(computeAnalytics([], NOW).insights).toEqual([]);
  });
});
