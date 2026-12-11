"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, BellRing, CalendarClock, ExternalLink, MailPlus, RotateCcw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "../ui/primitives";
import { JOB_STAGES, type JobApplication } from "@/lib/types";
import { DOTS, STAGE_META, TONES } from "@/lib/ui-meta";
import { daysSince, GIVE_UP_DAYS, needsFollowUp, quietSince } from "@/lib/jobs/merge";
import { canFollowUp } from "@/lib/jobs/followup";
import { dueLabel, gmailLink, timeAgo } from "@/lib/format";
import type { FollowUpRequest, JobPatch } from "../data";
import { FollowUpComposer } from "./FollowUpComposer";

export function JobDrawer({
  job, accountEmail, senderName, demo, onClose, onUpdate, onDelete, onFollowUp,
}: {
  job: JobApplication;
  accountEmail: string;
  senderName: string;
  demo: boolean;
  onFollowUp: (req: FollowUpRequest) => Promise<{ draftUrl: string | null }>;
  onClose: () => void;
  onUpdate: (patch: JobPatch) => void;
  onDelete: () => void;
}) {
  const [notes, setNotes] = useState(job.notes);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [composing, setComposing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => setNotes(job.notes), [job.id, job.notes]);
  useEffect(() => setComposing(false), [job.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const saveNotes = () => notes !== job.notes && onUpdate({ notes });
  const due = job.nextDeadline ? dueLabel(job.nextDeadline) : null;
  const followUp = needsFollowUp(job);
  const followUpKind = canFollowUp(job);
  const followedUpLast = !!job.followedUpAt && quietSince(job) === job.followedUpAt;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal aria-label={`${job.company} application`}>
      <div className="absolute inset-0 bg-black/20 backdrop-blur-[1px] dark:bg-black/50" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className="animate-drawer relative flex h-full w-full max-w-[460px] flex-col border-l border-border bg-surface shadow-2xl outline-none"
      >
        {/* Header */}
        <div className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <input
              defaultValue={job.company}
              key={`c-${job.id}`}
              onBlur={(e) => e.target.value.trim() && e.target.value !== job.company && onUpdate({ company: e.target.value.trim() })}
              className="w-full rounded bg-transparent text-lg font-semibold tracking-tight hover:bg-subtle focus:bg-subtle focus:outline-none"
              aria-label="Company"
            />
            <input
              defaultValue={job.role ?? ""}
              key={`r-${job.id}`}
              placeholder="Add role"
              onBlur={(e) => e.target.value !== (job.role ?? "") && onUpdate({ role: e.target.value })}
              className="w-full rounded bg-transparent text-sm text-muted-foreground placeholder:text-faint hover:bg-subtle focus:bg-subtle focus:outline-none"
              aria-label="Role"
            />
          </div>
          <IconButton label="Close" onClick={onClose}><X className="size-4" /></IconButton>
        </div>

        <div className="scroll-quiet flex-1 overflow-y-auto px-5 py-4">
          {/* Stage */}
          <div className="grid grid-cols-5 gap-1 rounded-lg bg-subtle p-1">
            {JOB_STAGES.map((s) => (
              <button
                key={s}
                onClick={() => s !== job.stage && onUpdate({ stage: s })}
                className={cn(
                  "flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors",
                  job.stage === s ? cn("shadow-sm", TONES[STAGE_META[s].tone]) : "text-muted-foreground hover:text-foreground"
                )}
              >
                {job.stage === s && <span className={cn("size-1.5 rounded-full", DOTS[STAGE_META[s].tone])} />}
                {STAGE_META[s].label}
              </button>
            ))}
          </div>
          <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
            {job.stageLocked ? (
              <>
                Stage set manually.
                <button onClick={() => onUpdate({ stageLocked: false })} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                  <RotateCcw className="size-3" /> Use detected stage
                </button>
              </>
            ) : (
              "Stage detected from your emails. Drag the card or pick a stage to override."
            )}
          </p>

          {/* Facts */}
          <dl className="mt-5 grid grid-cols-3 gap-3 text-[13px]">
            <div><dt className="text-xs text-muted-foreground">First email</dt><dd className="mt-0.5 font-medium">{new Date(job.appliedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Last activity</dt><dd className="mt-0.5 font-medium">{timeAgo(job.lastActivityAt)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Via</dt><dd className="mt-0.5 truncate font-medium">{job.ats ?? "Direct email"}</dd></div>
          </dl>

          {/* Callouts */}
          {due && (
            <div className={cn(
              "mt-4 flex items-start gap-2.5 rounded-lg border p-3 text-[13px]",
              due.tone === "later" ? "border-border" : "border-amber-300/60 bg-amber-50/60 dark:border-amber-400/20 dark:bg-amber-400/5"
            )}>
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <div className="font-medium">{due.text}</div>
                <div className="text-muted-foreground">
                  {new Date(job.nextDeadline!).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
                </div>
              </div>
            </div>
          )}
          {composing ? (
            <FollowUpComposer
              key={job.id}
              job={job}
              senderName={senderName}
              demo={demo}
              onSave={onFollowUp}
              onClose={() => setComposing(false)}
            />
          ) : followUp ? (
            <div className="mt-4 rounded-lg border border-border p-3 text-[13px]">
              <div className="flex items-start gap-2.5">
                <BellRing className="mt-0.5 size-4 shrink-0 text-brand" />
                <div className="flex-1">
                  <div className="font-medium">
                    No reply in {daysSince(quietSince(job))} days{followedUpLast ? " since your follow-up" : ""}
                  </div>
                  <div className="text-muted-foreground">
                    {followedUpLast ? "One more short nudge is fine. After that, it's usually time to move on." : "A short, polite follow-up often gets a response."}
                  </div>
                </div>
              </div>
              <Button size="sm" variant="primary" className="mt-3" icon={<MailPlus className="size-3.5" />} onClick={() => setComposing(true)}>
                Write follow-up
              </Button>
            </div>
          ) : followUpKind && !job.archived ? (
            <div className="mt-4 flex items-center justify-between gap-3 text-[13px]">
              <span className="text-muted-foreground">
                {followUpKind === "feedback"
                  ? "Recruiters often share feedback if you ask."
                  : daysSince(quietSince(job)) >= GIVE_UP_DAYS
                    ? `No reply in ${daysSince(quietSince(job))} days. This one has probably gone quiet.`
                    : job.followedUpAt ? `You followed up ${timeAgo(job.followedUpAt)}.` : "No follow-up needed yet."}
              </span>
              <Button size="sm" variant="ghost" icon={<MailPlus className="size-3.5" />} onClick={() => setComposing(true)}>
                {followUpKind === "feedback" ? "Ask for feedback" : "Write follow-up"}
              </Button>
            </div>
          ) : null}

          {/* Timeline */}
          <h3 className="mb-3 mt-6 text-xs font-medium uppercase tracking-wide text-muted-foreground">Timeline</h3>
          <ol className="relative space-y-4 border-l border-border pl-5">
            {job.events.map((ev) => {
              const tone = ev.stage ? STAGE_META[ev.stage].tone : "gray";
              return (
                <li key={ev.messageId} className="relative">
                  <span className={cn("absolute -left-[25px] top-1.5 size-2 rounded-full ring-4 ring-surface", DOTS[tone])} />
                  <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                    <span>{ev.stage ? STAGE_META[ev.stage].label : "Update"} · {new Date(ev.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                    {!demo && (
                      <a href={gmailLink(accountEmail, ev.messageId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-foreground">
                        Gmail <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                  <div className="mt-0.5 text-[13px] font-medium leading-snug">{ev.subject}</div>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{ev.summary}</p>
                  <div className="mt-1 text-[11px] text-faint">{ev.fromName} &lt;{ev.fromEmail}&gt;</div>
                </li>
              );
            })}
          </ol>

          {/* Notes */}
          <h3 className="mb-2 mt-6 text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</h3>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={saveNotes}
            rows={4}
            placeholder="Interviewer names, salary range, what to prepare…"
            className="w-full resize-y rounded-lg border border-border bg-background p-2.5 text-[13px] placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-border px-5 py-3">
          <Button
            size="sm"
            icon={job.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
            onClick={() => onUpdate({ archived: !job.archived })}
          >
            {job.archived ? "Unarchive" : "Archive"}
          </Button>
          <div className="flex-1" />
          {confirmDelete ? (
            <>
              <span className="text-xs text-muted-foreground">Remove from tracker?</span>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
              <Button size="sm" variant="danger" onClick={onDelete}>Remove</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmDelete(true)}>
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
