"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, BellRing, BriefcaseBusiness, CalendarClock, RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";
import { cn } from "@/lib/utils";
import { useData, type FollowUpRequest } from "../data";
import { Button, EmptyState, Kbd, Skeleton } from "../ui/primitives";
import { JOB_STAGES, type JobApplication, type JobStage } from "@/lib/types";
import { STAGE_META, DOTS } from "@/lib/ui-meta";
import { daysSince, needsFollowUp, pipelineStats, quietSince } from "@/lib/jobs/merge";
import { dueLabel, timeAgo } from "@/lib/format";
import { JobDrawer } from "./JobDrawer";

type Filter = "all" | "followup" | "deadlines";

export function JobsView() {
  const { source, account } = useData();
  const [jobs, setJobs] = useState<JobApplication[] | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<JobStage | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!account) return;
    try {
      const res = await source.jobs(account._id);
      setJobs(res.jobs);
      setLastSyncedAt(res.lastSyncedAt);
      return res;
    } catch (e) {
      toast.error((e as Error).message);
      setJobs([]);
    }
  }, [source, account]);

  const sync = useCallback(async (quiet = false) => {
    if (!account) return;
    setSyncing(true);
    try {
      const r = await source.sync(account._id);
      await load();
      if (!quiet) {
        const parts = [
          r.created && `found ${r.created} new application${r.created === 1 ? "" : "s"}`,
          r.updated && `updated ${r.updated}`,
          r.removed && `removed ${r.removed} that ${r.removed === 1 ? "wasn't a real application" : "weren't real applications"}`,
        ].filter(Boolean) as string[];
        if (r.incomplete) parts.push("more emails left to check, sync again to continue");
        const msg = parts.join(", ");
        toast.success(msg ? msg[0].toUpperCase() + msg.slice(1) : `Up to date · checked ${r.scanned} email${r.scanned === 1 ? "" : "s"}`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }, [source, account, load]);

  // Load, then auto-sync on first visit or when the last sync is over 30 minutes old.
  useEffect(() => {
    setJobs(null);
    load().then((res) => {
      if (!res || source.mode === "demo") return;
      const stale = !res.lastSyncedAt || Date.now() - new Date(res.lastSyncedAt).getTime() > 30 * 60e3;
      if (stale) sync(res.jobs.length > 0);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  // "/" focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement).closest("input,textarea,select")) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const update = useCallback(async (id: string, patch: Parameters<typeof source.updateJob>[1]) => {
    const prev = jobs;
    setJobs((js) => js?.map((j) => (j.id === id ? { ...j, ...patch, ...(patch.stage ? { stageLocked: true } : {}) } : j)) ?? js);
    try {
      const saved = await source.updateJob(id, patch);
      setJobs((js) => js?.map((j) => (j.id === id ? saved : j)) ?? js);
    } catch (e) {
      setJobs(prev);
      toast.error((e as Error).message);
    }
  }, [source, jobs]);

  const followUp = useCallback(async (id: string, req: FollowUpRequest) => {
    const r = await source.draftFollowUp(id, req);
    setJobs((js) => js?.map((j) => (j.id === id ? r.job : j)) ?? js);
    return { draftUrl: r.draftUrl };
  }, [source]);

  const remove = useCallback(async (id: string) => {
    setOpenId(null);
    setJobs((js) => js?.filter((j) => j.id !== id) ?? js);
    try {
      await source.deleteJob(id);
      toast.success("Application removed");
    } catch (e) {
      toast.error((e as Error).message);
      load();
    }
  }, [source, load]);

  const now = Date.now();
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (jobs || [])
      .filter((j) => showArchived || !j.archived)
      .filter((j) => !q || `${j.company} ${j.role ?? ""}`.toLowerCase().includes(q))
      .filter((j) =>
        filter === "followup" ? needsFollowUp(j, now)
          : filter === "deadlines" ? !!j.nextDeadline
          : true
      );
  }, [jobs, query, filter, showArchived, now]);

  const stats = useMemo(() => pipelineStats(jobs || [], now), [jobs, now]);
  const deadlines = (jobs || []).filter((j) => j.nextDeadline && !j.archived).length;
  const open = jobs?.find((j) => j.id === openId) ?? null;

  if (!account) return null;

  return (
    <div className="scroll-quiet flex min-h-0 flex-1 flex-col overflow-y-auto md:overflow-hidden">
      {/* Header */}
      <div className="border-b border-border px-5 pb-4 pt-5 md:px-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Job tracker</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Built automatically from {account.email}
              {lastSyncedAt && <> · synced {timeAgo(lastSyncedAt)}</>}
            </p>
          </div>
          <Button variant="primary" onClick={() => sync()} loading={syncing} icon={<RefreshCw className="size-3.5" />}>
            {syncing ? "Scanning inbox…" : "Sync"}
          </Button>
        </div>

        {/* Stats */}
        <dl className="mt-5 grid grid-cols-3 gap-x-6 gap-y-3 sm:grid-cols-5">
          {[
            { label: "Applications", value: stats.total },
            { label: "In progress", value: stats.open },
            { label: "Interviews", value: stats.interviews },
            { label: "Offers", value: stats.offers },
            { label: "Response rate", value: `${stats.responseRate}%`, hint: "Applications that got any reply beyond the confirmation" },
          ].map((s) => (
            <div key={s.label} title={s.hint}>
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="mt-0.5 text-xl font-semibold md:text-2xl tabular-nums tracking-tight">
                {jobs ? s.value : <Skeleton className="mt-1 h-7 w-10" />}
              </dd>
            </div>
          ))}
        </dl>

        {/* Toolbar */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setQuery(""), e.currentTarget.blur())}
              placeholder="Search company or role"
              className="h-8 w-full rounded-md border border-border bg-surface pl-8 pr-8 text-sm placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand/30"
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2"><Kbd>/</Kbd></span>
          </div>
          <div className="flex items-center gap-1 rounded-md border border-border bg-surface p-0.5 text-[13px]">
            {([
              ["all", "All", null],
              ["followup", "Follow up", stats.followUps],
              ["deadlines", "Deadlines", deadlines],
            ] as [Filter, string, number | null][]).map(([key, label, count]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded px-2.5 transition-colors",
                  filter === key ? "bg-subtle font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {key === "followup" && <BellRing className="size-3.5" />}
                {key === "deadlines" && <CalendarClock className="size-3.5" />}
                {label}
                {!!count && <span className="tabular-nums text-faint">{count}</span>}
              </button>
            ))}
          </div>
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[13px] text-muted-foreground">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="accent-[var(--brand)]" />
            Show archived
          </label>
        </div>
      </div>

      {/* Board */}
      {jobs === null ? (
        <BoardSkeleton />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<BriefcaseBusiness className="size-5" />}
          title={syncing ? "Scanning your inbox…" : "No applications found yet"}
          action={!syncing && <Button variant="primary" onClick={() => sync()} icon={<RefreshCw className="size-3.5" />}>Sync now</Button>}
        >
          {syncing
            ? "Looking for application confirmations, assessments, interviews and offers from the last 120 days. The first scan can take up to a minute."
            : "Intent looks for application confirmations, assessments, interview invites, offers and rejections in the last 120 days of your Gmail."}
        </EmptyState>
      ) : (
        <div className="scroll-quiet flex shrink-0 snap-x scroll-px-5 md:min-h-0 md:flex-1 md:shrink gap-3 overflow-x-auto px-5 py-4 md:px-8">
          {JOB_STAGES.map((stage) => {
            const col = visible
              .filter((j) => j.stage === stage)
              .sort((a, b) => (a.nextDeadline && b.nextDeadline ? a.nextDeadline.localeCompare(b.nextDeadline) : a.nextDeadline ? -1 : b.nextDeadline ? 1 : b.lastActivityAt.localeCompare(a.lastActivityAt)));
            const meta = STAGE_META[stage];
            return (
              <section
                key={stage}
                aria-label={meta.label}
                onDragOver={(e) => { e.preventDefault(); setDragOver(stage); }}
                onDragLeave={() => setDragOver((s) => (s === stage ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(null);
                  const id = e.dataTransfer.getData("text/job");
                  const job = jobs.find((j) => j.id === id);
                  if (job && job.stage !== stage) {
                    update(id, { stage });
                    toast.success(`${job.company} moved to ${meta.label}`);
                  }
                }}
                className={cn(
                  "flex w-[80vw] shrink-0 snap-start flex-col rounded-xl transition-colors sm:w-[272px] xl:w-auto xl:min-w-[220px] xl:flex-1 xl:shrink",
                  stage === "rejected" && "opacity-90 xl:flex-[0.85]",
                  dragOver === stage && "bg-brand-soft/60 ring-1 ring-brand/30"
                )}
              >
                <header className="flex items-center gap-2 px-1.5 pb-2 pt-1" title={meta.hint}>
                  <span className={cn("size-2 rounded-full", DOTS[meta.tone])} />
                  <h2 className="text-[13px] font-medium">{meta.label}</h2>
                  <span className="text-[13px] tabular-nums text-faint">{col.length}</span>
                </header>
                <div className="scroll-quiet flex min-h-24 flex-1 flex-col gap-2 pb-6 md:overflow-y-auto">
                  {col.map((job) => (
                    <JobCard key={job.id} job={job} now={now} onOpen={() => setOpenId(job.id)} />
                  ))}
                  {col.length === 0 && (
                    <div className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-faint">
                      {filter === "all" && !query ? "Nothing here" : "No matches"}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {open && (
        <JobDrawer
          job={open}
          accountEmail={account.email}
          senderName={account.name}
          demo={source.mode === "demo"}
          onClose={() => setOpenId(null)}
          onUpdate={(patch) => update(open.id, patch)}
          onDelete={() => remove(open.id)}
          onFollowUp={(req) => followUp(open.id, req)}
        />
      )}
    </div>
  );
}

function JobCard({ job, now, onOpen }: { job: JobApplication; now: number; onOpen: () => void }) {
  const due = job.nextDeadline ? dueLabel(job.nextDeadline, now) : null;
  const stale = needsFollowUp(job, now);
  const latest = job.events[0];

  return (
    <button
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/job", job.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onOpen}
      className={cn(
        "group w-full cursor-pointer rounded-lg border border-border bg-surface p-3 text-left shadow-[0_1px_0_rgba(0,0,0,0.03)] transition-[border-color,box-shadow] hover:border-faint/60 hover:shadow-sm active:cursor-grabbing",
        job.archived && "opacity-55"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{job.company}</div>
          <div className="truncate text-[13px] text-muted-foreground">{job.role || "Role not detected"}</div>
        </div>
        {job.archived && <Archive className="mt-0.5 size-3.5 shrink-0 text-faint" />}
      </div>

      {latest?.summary && (
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{latest.summary}</p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        {due && (
          <span className={cn(
            "inline-flex h-5 items-center gap-1 rounded px-1.5 font-medium",
            due.tone === "overdue" ? "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300"
              : due.tone === "soon" ? "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300"
              : "bg-subtle text-muted-foreground"
          )}>
            <CalendarClock className="size-3" /> {due.text}
          </span>
        )}
        {stale && (
          <span className="inline-flex h-5 items-center gap-1 rounded bg-subtle px-1.5 font-medium text-foreground/80">
            <BellRing className="size-3" /> No reply · {daysSince(quietSince(job), now)}d
          </span>
        )}
        {job.stageLocked && (
          <span className="inline-flex h-5 items-center rounded bg-subtle px-1.5 text-muted-foreground" title="Stage set manually">
            Manual
          </span>
        )}
        <span className="ml-auto text-faint">{timeAgo(job.lastActivityAt, now)}</span>
      </div>
    </button>
  );
}

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden px-5 py-4 md:px-8">
      {JOB_STAGES.map((s) => (
        <div key={s} className="w-[272px] shrink-0 space-y-2">
          <Skeleton className="mb-3 h-4 w-24" />
          {Array.from({ length: s === "applied" ? 3 : 2 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}
        </div>
      ))}
    </div>
  );
}
