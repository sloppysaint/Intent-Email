"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChartColumn, Lightbulb, Table2, TrendingUp, TriangleAlert } from "lucide-react";
import toast from "react-hot-toast";
import { cn } from "@/lib/utils";
import { useData } from "../data";
import { EmptyState, Skeleton } from "../ui/primitives";
import type { JobApplication } from "@/lib/types";
import { computeAnalytics, NO_REPLY_DAYS, type Analytics, type Insight } from "@/lib/jobs/analytics";
import { DOTS, STAGE_META } from "@/lib/ui-meta";

export function InsightsView() {
  const { source, account } = useData();
  const [jobs, setJobs] = useState<JobApplication[] | null>(null);

  useEffect(() => {
    if (!account) return;
    setJobs(null);
    source.jobs(account._id)
      .then((r) => setJobs(r.jobs))
      .catch((e) => { toast.error((e as Error).message); setJobs([]); });
  }, [source, account]);

  const a = useMemo(() => (jobs ? computeAnalytics(jobs) : null), [jobs]);
  if (!account) return null;

  return (
    <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-5 md:px-8">
        <h1 className="text-xl font-semibold tracking-tight">Insights</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          What&apos;s working in your job search
          {a && a.total > 0 && <> · based on {a.total} application{a.total === 1 ? "" : "s"}</>}
        </p>

        {!a ? (
          <LoadingState />
        ) : a.total === 0 ? (
          <EmptyState
            icon={<ChartColumn className="size-5" />}
            title="No applications to analyse yet"
            action={<Link href={`${source.base}/jobs`} className="text-sm font-medium text-brand hover:underline">Go to the job tracker and sync →</Link>}
          >
            Insights are built from the applications Intent finds in your inbox.
          </EmptyState>
        ) : (
          <Dashboard a={a} />
        )}
      </div>
    </div>
  );
}

function Dashboard({ a }: { a: Analytics }) {
  return (
    <>
      {a.total < 10 && (
        <p className="mt-4 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-muted-foreground">
          Small sample: these numbers get more reliable as more applications come in.
        </p>
      )}

      {/* KPI row */}
      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Applications" value={String(a.total)} />
        <Stat label="Reply rate" value={`${a.replyRate}%`} hint="Got any human reply, including rejections" />
        <Stat label="Interview rate" value={`${a.interviewRate}%`} hint="Reached at least one interview" />
        <Stat label="Offer rate" value={`${a.offerRate}%`} />
        <Stat
          className="col-span-2 sm:col-span-1"
          label="Typical reply time"
          value={a.medianReplyDays === null ? "–" : `${Math.round(a.medianReplyDays)} days`}
          hint="Median days from applying to the first reply"
        />
      </dl>

      {/* Findings */}
      {a.insights.length > 0 && (
        <section className="mt-6" aria-label="Findings">
          <h2 className="mb-3 text-sm font-semibold">Findings</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {a.insights.map((i) => <FindingCard key={i.title} insight={i} />)}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <FunnelCard a={a} />
        <OutcomesCard a={a} />
        <ChannelsCard a={a} />
        <ReplyTimeCard a={a} />
        <div className="lg:col-span-2"><WeeklyCard a={a} /></div>
      </div>

      <p className="mt-8 text-xs text-faint">
        Archived applications are excluded. “No reply” means no human reply after {NO_REPLY_DAYS} days.
        Channels are inferred from the sender of the first email (for example LinkedIn, a company careers site via Greenhouse or Workday, or a direct email from a recruiter).
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

function Stat({ label, value, hint, className }: { label: string; value: string; hint?: string; className?: string }) {
  return (
    <div className={cn("bg-surface px-4 py-3.5", className)} title={hint}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
    </div>
  );
}

const TONE_ICON: Record<Insight["tone"], ReactNode> = {
  good: <TrendingUp className="size-4 text-chart" aria-label="Positive" />,
  warn: <TriangleAlert className="size-4 text-amber-600 dark:text-amber-400" aria-label="Needs attention" />,
  info: <Lightbulb className="size-4 text-muted-foreground" aria-label="Tip" />,
};

function FindingCard({ insight }: { insight: Insight }) {
  return (
    <li className="flex gap-3 rounded-xl border border-border bg-surface p-4">
      <span className="mt-0.5 shrink-0">{TONE_ICON[insight.tone]}</span>
      <div>
        <p className="text-sm font-medium leading-snug">{insight.title}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{insight.detail}</p>
      </div>
    </li>
  );
}

/** Card with a title and a chart ↔ table toggle (every value is reachable without hover). */
function ChartCard({
  title, subtitle, table, children,
}: {
  title: string;
  subtitle?: ReactNode;
  table: { head: string[]; rows: (string | number)[][] };
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <header className="mb-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
        <button
          onClick={() => setShowTable((v) => !v)}
          aria-pressed={showTable}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs transition-colors",
            showTable ? "bg-subtle text-foreground" : "text-muted-foreground hover:bg-subtle hover:text-foreground"
          )}
        >
          <Table2 className="size-3.5" /> Table
        </button>
      </header>
      {showTable ? (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              {table.head.map((h, i) => <th key={h} className={cn("pb-2 font-medium", i > 0 && "text-right")}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i} className="border-b border-border/60 last:border-0">
                {r.map((c, j) => <td key={j} className={cn("py-1.5", j > 0 && "text-right tabular-nums")}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        children
      )}
    </section>
  );
}

/** CSS-only tooltip shown on hover and on keyboard focus of its parent `.group`. */
function Tip({ children, side = "top" }: { children: ReactNode; side?: "top" | "right" }) {
  return (
    <span
      role="tooltip"
      className={cn(
        "pointer-events-none absolute z-10 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
        side === "top" ? "bottom-full left-1/2 mb-1.5 -translate-x-1/2" : "left-full top-1/2 ml-2 -translate-y-1/2"
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------

function FunnelCard({ a }: { a: Analytics }) {
  const max = Math.max(1, a.funnel[0].count);
  return (
    <ChartCard
      title="Funnel"
      subtitle="How far your applications get"
      table={{ head: ["Step", "Applications", "Of previous step"], rows: a.funnel.map((s) => [s.label, s.count, s.ofPrev === null ? "–" : `${s.ofPrev}%`]) }}
    >
      <ol className="space-y-2.5">
        {a.funnel.map((s) => (
          <li key={s.key} className="grid grid-cols-[150px_1fr] items-center gap-3 text-[13px] sm:grid-cols-[170px_1fr]">
            <span className="truncate text-muted-foreground">{s.label}</span>
            <div className="flex items-center gap-2">
              <div
                tabIndex={0}
                aria-label={`${s.label}: ${s.count} applications${s.ofPrev !== null ? `, ${s.ofPrev}% of the previous step` : ""}`}
                className="group relative h-5 rounded-r bg-chart outline-none"
                style={{ width: `${Math.max(1.5, (s.count / max) * 100)}%` }}
              >
                <Tip>{s.count} of {a.total} applications ({s.ofTotal}%)</Tip>
              </div>
              <span className="shrink-0 font-medium">{s.count}</span>
              {s.ofPrev !== null && <span className="shrink-0 text-xs text-faint">{s.ofPrev}%</span>}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-faint">Percentages are conversion from the step above.</p>
    </ChartCard>
  );
}

function OutcomesCard({ a }: { a: Analytics }) {
  const max = Math.max(1, ...a.outcomes.map((o) => o.count));
  const closed = new Set(["noReply", "rejected"]);
  return (
    <ChartCard
      title="Where your applications stand"
      subtitle={<>Open applications in <Swatch className="bg-chart" /> green, closed ones in <Swatch className="bg-chart-muted" /> grey</>}
      table={{ head: ["Status", "Applications", "Share"], rows: a.outcomes.map((o) => [o.label, o.count, `${o.share}%`]) }}
    >
      <ul className="space-y-2.5">
        {a.outcomes.map((o) => (
          <li key={o.key} className="grid grid-cols-[150px_1fr] items-center gap-3 text-[13px] sm:grid-cols-[170px_1fr]" title={o.hint}>
            <span className="flex items-center gap-2 truncate text-muted-foreground">
              <span className={cn("size-2 shrink-0 rounded-full", o.stage ? DOTS[STAGE_META[o.stage].tone] : "border border-faint")} />
              {o.label}
            </span>
            <div className="flex items-center gap-2">
              {o.count > 0 && (
                <div
                  tabIndex={0}
                  aria-label={`${o.label}: ${o.count} (${o.share}%)`}
                  className={cn("group relative h-5 rounded-r outline-none", closed.has(o.key) ? "bg-chart-muted" : "bg-chart")}
                  style={{ width: `${(o.count / max) * 100}%` }}
                >
                  <Tip>{o.hint}</Tip>
                </div>
              )}
              <span className="shrink-0 font-medium">{o.count}</span>
              <span className="shrink-0 text-xs text-faint">{o.share}%</span>
            </div>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

function Swatch({ className }: { className: string }) {
  return <span className={cn("mx-0.5 inline-block size-2.5 translate-y-px rounded-sm", className)} aria-hidden />;
}

function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-center gap-2" role="img" aria-label={label}>
      <div className="h-2 flex-1 rounded-full bg-chart-track">
        <div className="h-2 rounded-full bg-chart" style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 shrink-0 text-right text-[13px] font-medium">{value}%</span>
    </div>
  );
}

function ChannelsCard({ a }: { a: Analytics }) {
  return (
    <ChartCard
      title="Results by channel"
      subtitle="Where you applied, and how often it led somewhere"
      table={{
        head: ["Channel", "Applications", "Reply rate", "Interview rate"],
        rows: a.channels.map((c) => [c.channel, c.total, `${c.replyRate}%`, `${c.interviewRate}%`]),
      }}
    >
      <div className="grid grid-cols-[minmax(0,1.3fr)_40px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-[13px]">
        <span className="text-xs text-muted-foreground">Channel</span>
        <span className="text-right text-xs text-muted-foreground">Apps</span>
        <span className="text-xs text-muted-foreground">Got a reply</span>
        <span className="text-xs text-muted-foreground">Interview</span>
        {a.channels.map((c) => (
          <ChannelRow key={c.channel} c={c} />
        ))}
      </div>
    </ChartCard>
  );
}

function ChannelRow({ c }: { c: Analytics["channels"][number] }) {
  return (
    <>
      <span className="leading-snug">
        {c.channel}
        {c.total < 3 && <span className="ml-1.5 text-xs text-faint">small sample</span>}
      </span>
      <span className="text-right tabular-nums text-muted-foreground">{c.total}</span>
      <Meter value={c.replyRate} label={`${c.channel}: ${c.replied} of ${c.total} got a reply`} />
      <Meter value={c.interviewRate} label={`${c.channel}: ${c.interviews} of ${c.total} reached an interview`} />
    </>
  );
}

/** Vertical columns with an optional emphasised column and gridlines. */
function Columns({
  data, height = 140, emphasis, labelAll,
}: {
  data: { label: string; value: number; tip: string; emphasis?: boolean; tick?: boolean }[];
  height?: number;
  emphasis?: boolean;
  labelAll?: boolean;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const top = Math.max(2, Math.ceil(max / 2) * 2); // even, clean top tick
  const ticks = [0, top / 2, top];
  const maxIdx = data.findIndex((d) => d.value === max);

  return (
    <div className="flex gap-2 pt-4">
      {/* y-axis ticks */}
      <div className="relative w-5 shrink-0 text-right text-[11px] tabular-nums text-faint" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 leading-none" style={{ bottom: `${(t / top) * height}px`, transform: "translateY(50%)" }}>{t}</span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height }}>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(t / top) * height}px` }} />
          ))}
          <div className="absolute inset-0 flex items-end justify-around gap-0.5">
            {data.map((d, i) => {
              const showLabel = labelAll || d.emphasis || i === maxIdx;
              return (
                <div key={d.label + i} className="flex h-full flex-1 flex-col items-center justify-end">
                  <div
                    tabIndex={0}
                    aria-label={d.tip}
                    className={cn(
                      "group relative w-full max-w-6 shrink-0 rounded-t outline-none",
                      emphasis && !d.emphasis ? "bg-chart-muted" : "bg-chart"
                    )}
                    style={{ height: d.value ? `${(d.value / top) * 100}%` : 0 }}
                  >
                    {/* value on the cap, positioned outside the bar so it never shortens it */}
                    {showLabel && d.value > 0 && (
                      <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-[11px] font-medium tabular-nums">{d.value}</span>
                    )}
                    <Tip>{d.tip}</Tip>
                  </div>
                  {/* zero-height columns still get a hover target */}
                  {d.value === 0 && (
                    <div tabIndex={0} aria-label={d.tip} className="group relative h-3 w-full max-w-6 outline-none"><Tip>{d.tip}</Tip></div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-1.5 flex h-4 justify-around gap-0.5 text-[11px] text-faint">
          {data.map((d, i) => (
            // Each tick is centred under its column but may extend into empty neighbours,
            // so sparse labels are never truncated. The last one is right-aligned to stay inside.
            <span key={d.label + i} className="relative min-w-0 flex-1">
              {d.tick !== false && (
                <span className={cn("absolute top-0 whitespace-nowrap", i === data.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2")}>
                  {d.label}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function ReplyTimeCard({ a }: { a: Analytics }) {
  return (
    <ChartCard
      title="How long replies take"
      subtitle={
        a.medianReplyDays === null
          ? "Not enough replies yet"
          : <>Half of replies came within <b className="font-medium text-foreground">{Math.round(a.medianReplyDays)} days</b>, based on {a.timedReplies} replies</>
      }
      table={{ head: ["Time to first reply", "Replies"], rows: a.replyBuckets.map((b) => [b.label, b.count]) }}
    >
      <Columns
        labelAll
        data={a.replyBuckets.map((b) => ({ label: b.label.replace(" days", "d"), value: b.count, tip: `${b.count} repl${b.count === 1 ? "y" : "ies"} after ${b.label}` }))}
      />
    </ChartCard>
  );
}

function WeeklyCard({ a }: { a: Analytics }) {
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <ChartCard
      title="Applications per week"
      subtitle={<>Last 12 weeks · this week in <Swatch className="bg-chart" /> green</>}
      table={{ head: ["Week of", "Applications"], rows: a.weeks.map((w) => [fmt(w.start) + (w.current ? " (this week)" : ""), w.count]) }}
    >
      <Columns
        emphasis
        height={120}
        data={a.weeks.map((w, i) => ({
          label: w.current ? "This week" : fmt(w.start),
          value: w.count,
          emphasis: w.current,
          tick: w.current || (i % 3 === 0 && i < a.weeks.length - 4), // keep clear of the "This week" label
          tip: `${w.current ? "This week" : `Week of ${fmt(w.start)}`}: ${w.count} application${w.count === 1 ? "" : "s"}`,
        }))}
      />
    </ChartCard>
  );
}

function LoadingState() {
  return (
    <div className="mt-6 space-y-6">
      <Skeleton className="h-20 w-full rounded-xl" />
      <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-20 rounded-xl" /><Skeleton className="h-20 rounded-xl" /></div>
      <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>
    </div>
  );
}
