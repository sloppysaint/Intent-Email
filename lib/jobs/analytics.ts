// Job-search analytics, computed from the tracked applications.
// Pure functions: used by the Insights page (live and demo) and by the tests.

import type { JobApplication, JobStage } from "../types";
import { atsFor } from "./detect";

const DAY = 86400e3;
const RANK: Record<Exclude<JobStage, "rejected">, number> = { applied: 1, assessment: 2, interview: 3, offer: 4 };

/** After this many days without any reply, an application counts as "no reply" (ghosted). */
export const NO_REPLY_DAYS = 21;

// ---------------------------------------------------------------------------
// Per-application facts
// ---------------------------------------------------------------------------

/** Furthest positive stage reached, ignoring a final rejection (a rejected interview still reached "interview"). */
export function furthestStage(app: JobApplication): Exclude<JobStage, "rejected"> {
  let best: Exclude<JobStage, "rejected"> = "applied";
  const stages = app.events.map((e) => e.stage);
  if (app.stageLocked) stages.push(app.stage);
  for (const s of stages) if (s && s !== "rejected" && RANK[s] > RANK[best]) best = s;
  return best;
}

/** The company answered with anything beyond an automatic confirmation (including a rejection). */
export function gotReply(app: JobApplication): boolean {
  return app.events.some((e) => e.stage && e.stage !== "applied") || (app.stageLocked && app.stage !== "applied");
}

/**
 * Days between the application email and the first real reply. Null when there
 * was no reply, or when the first email we have is already a reply (so the
 * application date is unknown).
 */
export function replyDays(app: JobApplication): number | null {
  const sorted = [...app.events].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted[0]?.stage !== "applied") return null;
  const reply = sorted.find((e) => e.stage && e.stage !== "applied");
  if (!reply) return null;
  return Math.max(0, (Date.parse(reply.date) - Date.parse(sorted[0].date)) / DAY);
}

export type Outcome = "offer" | "interview" | "assessment" | "waiting" | "noReply" | "rejected";

export const OUTCOMES: { key: Outcome; label: string; stage: JobStage | null; hint: string }[] = [
  { key: "offer", label: "Offer", stage: "offer", hint: "Received an offer" },
  { key: "interview", label: "Interviewing", stage: "interview", hint: "Currently in interviews" },
  { key: "assessment", label: "Assessment", stage: "assessment", hint: "Test or take-home in progress" },
  { key: "waiting", label: "Waiting", stage: "applied", hint: `Applied less than ${NO_REPLY_DAYS} days ago, no reply yet` },
  { key: "noReply", label: "No reply", stage: null, hint: `No reply after ${NO_REPLY_DAYS}+ days. Likely ghosted` },
  { key: "rejected", label: "Rejected", stage: "rejected", hint: "Closed by the company" },
];

export function outcomeOf(app: JobApplication, now = Date.now()): Outcome {
  switch (app.stage) {
    case "offer": return "offer";
    case "interview": return "interview";
    case "assessment": return "assessment";
    case "rejected": return "rejected";
    default:
      return now - Date.parse(app.lastActivityAt) >= NO_REPLY_DAYS * DAY ? "noReply" : "waiting";
  }
}

// ---------------------------------------------------------------------------
// Channels: where the application was submitted
// ---------------------------------------------------------------------------

export type Channel = "Company careers site" | "LinkedIn" | "Job boards" | "Direct / referral" | "Unknown";

const JOB_BOARDS = new Set(["Indeed", "Naukri", "Wellfound", "Instahyre", "Unstop", "Internshala", "Glassdoor", "foundit"]);
const ASSESSMENT_TOOLS = new Set(["HackerRank", "Codility", "HackerEarth", "CodeSignal", "Mercer Mettl", "TestGorilla", "HireVue", "Karat", "Calendly", "GoodTime"]);

/** Inferred from the sender of the earliest email in the application. */
export function channelOf(app: JobApplication): Channel {
  const first = [...app.events].sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!first) return "Unknown";
  const ats = atsFor(first.fromEmail);
  if (!ats) return "Direct / referral";
  if (ats === "LinkedIn") return "LinkedIn";
  if (JOB_BOARDS.has(ats)) return "Job boards";
  if (ASSESSMENT_TOOLS.has(ats)) return "Unknown";
  return "Company careers site";
}

// ---------------------------------------------------------------------------
// Aggregates
// ---------------------------------------------------------------------------

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
}

function weekStart(ms: number): number {
  const d = new Date(ms);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setHours(0, 0, 0, 0);
  return d.getTime() - day * DAY;
}

export interface FunnelStep { key: string; label: string; count: number; ofPrev: number | null; ofTotal: number }
export interface ChannelRow { channel: Channel; total: number; replied: number; interviews: number; replyRate: number; interviewRate: number }
export interface Bucket { label: string; count: number }
export interface Week { start: number; count: number; current: boolean }
export interface Insight { tone: "good" | "warn" | "info"; title: string; detail: string }

export interface Analytics {
  total: number;
  replyRate: number;
  interviewRate: number;
  offerRate: number;
  medianReplyDays: number | null;
  p80ReplyDays: number | null;
  funnel: FunnelStep[];
  outcomes: { key: Outcome; label: string; stage: JobStage | null; hint: string; count: number; share: number }[];
  channels: ChannelRow[];
  replyBuckets: Bucket[];
  timedReplies: number;
  weeks: Week[];
  insights: Insight[];
}

const REPLY_BUCKETS: [string, number, number][] = [
  ["0–3 days", 0, 3], ["4–7 days", 3, 7], ["8–14 days", 7, 14], ["15–21 days", 14, 21], ["22+ days", 21, Infinity],
];

export function computeAnalytics(all: JobApplication[], now = Date.now(), weeksBack = 12): Analytics {
  const apps = all.filter((a) => !a.archived);
  const total = apps.length;

  // Funnel
  const replied = apps.filter(gotReply);
  const progressed = apps.filter((a) => RANK[furthestStage(a)] >= RANK.assessment);
  const interviewed = apps.filter((a) => RANK[furthestStage(a)] >= RANK.interview);
  const offers = apps.filter((a) => furthestStage(a) === "offer");
  const steps: [string, string, number][] = [
    ["applied", "Applied", total],
    ["replied", "Got a reply", replied.length],
    ["progressed", "Assessment or interview", progressed.length],
    ["interview", "Interview", interviewed.length],
    ["offer", "Offer", offers.length],
  ];
  const funnel = steps.map(([key, label, count], i) => ({
    key, label, count,
    ofPrev: i === 0 ? null : pct(count, steps[i - 1][2]),
    ofTotal: pct(count, total),
  }));

  // Outcomes
  const outcomeCounts = new Map<Outcome, number>();
  apps.forEach((a) => outcomeCounts.set(outcomeOf(a, now), (outcomeCounts.get(outcomeOf(a, now)) || 0) + 1));
  const outcomes = OUTCOMES.map((o) => ({ ...o, count: outcomeCounts.get(o.key) || 0, share: pct(outcomeCounts.get(o.key) || 0, total) }));

  // Channels (largest first, "Unknown" last)
  const byChannel = new Map<Channel, JobApplication[]>();
  apps.forEach((a) => byChannel.set(channelOf(a), [...(byChannel.get(channelOf(a)) || []), a]));
  const channels: ChannelRow[] = [...byChannel.entries()]
    .map(([channel, list]) => {
      const r = list.filter(gotReply).length;
      const iv = list.filter((a) => RANK[furthestStage(a)] >= RANK.interview).length;
      return { channel, total: list.length, replied: r, interviews: iv, replyRate: pct(r, list.length), interviewRate: pct(iv, list.length) };
    })
    .sort((a, b) => (a.channel === "Unknown" ? 1 : b.channel === "Unknown" ? -1 : b.total - a.total));

  // Reply timing
  const days = apps.map(replyDays).filter((d): d is number => d !== null);
  const replyBuckets = REPLY_BUCKETS.map(([label, lo, hi]) => ({
    label,
    count: days.filter((d) => (lo === 0 ? d >= 0 : d > lo) && d <= hi).length,
  }));

  // Weekly activity (by first email date)
  const thisWeek = weekStart(now);
  const weeks: Week[] = Array.from({ length: weeksBack }, (_, i) => {
    const start = thisWeek - (weeksBack - 1 - i) * 7 * DAY;
    return { start, count: 0, current: start === thisWeek };
  });
  for (const a of apps) {
    const w = weekStart(Date.parse(a.appliedAt));
    const slot = weeks.find((x) => x.start === w);
    if (slot) slot.count++;
  }

  const analytics: Analytics = {
    total,
    replyRate: pct(replied.length, total),
    interviewRate: pct(interviewed.length, total),
    offerRate: pct(offers.length, total),
    medianReplyDays: median(days),
    p80ReplyDays: quantile(days, 0.8),
    funnel,
    outcomes,
    channels,
    replyBuckets,
    timedReplies: days.length,
    weeks,
    insights: [],
  };
  analytics.insights = buildInsights(analytics, apps, now);
  return analytics;
}

// ---------------------------------------------------------------------------
// Plain-English findings. Only stated when the sample supports them.
// ---------------------------------------------------------------------------

const MIN_CHANNEL_SAMPLE = 3;

function buildInsights(a: Analytics, apps: JobApplication[], now: number): Insight[] {
  const out: Insight[] = [];
  if (a.total < 3) return out;

  // 1. Best vs worst channel by reply rate.
  const solid = a.channels.filter((c) => c.channel !== "Unknown" && c.total >= MIN_CHANNEL_SAMPLE);
  if (solid.length >= 2) {
    const best = solid.reduce((x, y) => (y.replyRate > x.replyRate ? y : x));
    const worst = solid.reduce((x, y) => (y.replyRate < x.replyRate ? y : x));
    if (best.replyRate - worst.replyRate >= 15) {
      out.push({
        tone: "good",
        title: `${best.channel} works best for you`,
        detail: `${best.replied} of ${best.total} applications there got a reply (${best.replyRate}%), compared with ${worst.replied} of ${worst.total} on ${worst.channel} (${worst.replyRate}%).`,
      });
    }
  }

  // 2. When to stop waiting.
  if (a.timedReplies >= 3 && a.p80ReplyDays !== null && a.medianReplyDays !== null) {
    const cutoff = Math.max(7, Math.ceil(a.p80ReplyDays));
    const waitingPast = apps.filter((x) => outcomeOf(x, now) === "noReply" || (x.stage === "applied" && (now - Date.parse(x.lastActivityAt)) / DAY > cutoff)).length;
    out.push({
      tone: "info",
      title: `Replies usually arrive within ${cutoff} days`,
      detail: `Half of your replies came within ${Math.round(a.medianReplyDays)} days and 80% within ${cutoff}.` +
        (waitingPast ? ` ${waitingPast} application${waitingPast === 1 ? " is" : "s are"} past that point, so follow up or move on.` : ""),
    });
  }

  // 3. Biggest drop-off in the funnel (after the first step, with enough volume).
  const drops = a.funnel.slice(1).filter((s, i) => a.funnel[i].count >= 3 && s.ofPrev !== null);
  if (drops.length) {
    const worst = drops.reduce((x, y) => ((y.ofPrev ?? 100) < (x.ofPrev ?? 100) ? y : x));
    const prev = a.funnel[a.funnel.indexOf(worst) - 1];
    const advice: Record<string, string> = {
      replied: "Most applications never get a human reply. Tailoring your CV and favouring referrals usually helps more than sending more applications.",
      progressed: "Companies reply but often stop at screening. Check that your CV matches each role's requirements.",
      interview: "You're getting assessments but few interviews. Practising timed coding tests could have the biggest payoff.",
      offer: "Interviews aren't converting yet. Mock interviews and a short debrief after each round help here.",
    };
    out.push({
      tone: "warn",
      title: `Biggest drop-off: ${prev.label.toLowerCase()} → ${worst.label.toLowerCase()} (${worst.ofPrev}%)`,
      detail: advice[worst.key] ?? "",
    });
  }

  // 4. Momentum: this week vs the average of the previous weeks that had activity.
  const past = a.weeks.slice(0, -1);
  const activeWeeks = past.filter((w) => w.count > 0);
  if (activeWeeks.length >= 3) {
    const avg = activeWeeks.reduce((s, w) => s + w.count, 0) / activeWeeks.length;
    const cur = a.weeks[a.weeks.length - 1].count;
    out.push({
      tone: cur >= avg ? "good" : "info",
      title: cur >= avg ? `On pace: ${cur} application${cur === 1 ? "" : "s"} this week` : `Quieter week: ${cur} application${cur === 1 ? "" : "s"} so far`,
      detail: `You've averaged ${avg.toFixed(1)} a week in your active weeks.`,
    });
  }

  return out;
}
