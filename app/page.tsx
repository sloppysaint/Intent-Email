import Link from "next/link";
import { ArrowRight, BellRing, CalendarClock, Cpu, Inbox, Lock, Workflow } from "lucide-react";
import { Logo } from "./components/AppShell";
import { ThemeToggle } from "./components/ThemeToggle";
import { SignInButton } from "./components/landing/AuthButtons";
import { demoEmails } from "@/lib/demo/emails";
import { detectJob } from "@/lib/jobs/detect";
import { mergeDetection, needsFollowUp } from "@/lib/jobs/merge";
import { dueLabel, timeAgo } from "@/lib/format";
import { STAGE_META, DOTS } from "@/lib/ui-meta";
import type { JobApplication, JobStage } from "@/lib/types";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic"; // preview dates are relative to "now"

// The hero preview is produced by the real detection engine running on the demo inbox.
function previewBoard(): JobApplication[] {
  const apps: JobApplication[] = [];
  let n = 0;
  for (const e of demoEmails().sort((a, b) => a.date.localeCompare(b.date))) {
    mergeDetection(apps, e, detectJob(e), { accountId: "demo", newId: () => `p${n++}` });
  }
  return apps;
}

const PREVIEW_STAGES: JobStage[] = ["applied", "assessment", "interview", "offer"];

export default function Home() {
  const apps = previewBoard();
  const now = Date.now();

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4 md:px-8">
        <Logo />
        <div className="flex-1" />
        <Link href="/demo/jobs" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">Live demo</Link>
        <ThemeToggle />
        <SignInButton size="sm" label="Sign in" />
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-14 md:px-8 md:pt-20">
        <div className="max-w-2xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-brand" /> For students and job seekers on Gmail
          </p>
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-balance md:text-[56px]">
            Your job search, tracked from your inbox.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground text-pretty">
            Intent reads your Gmail and builds your application tracker for you: every confirmation, assessment,
            interview, offer and rejection on one board, with deadlines and follow-up reminders. No spreadsheet.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/demo/jobs"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-brand px-4 text-sm font-medium text-brand-foreground shadow-sm hover:brightness-110"
            >
              Try the live demo <ArrowRight className="size-4" />
            </Link>
            <SignInButton />
          </div>
          <p className="mt-3 text-xs text-faint">The demo needs no sign-in. It runs the real detection engine on a sample inbox.</p>
        </div>

        {/* Preview board */}
        <div className="relative mt-14">
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(0,0,0,0.25)]">
            <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
              <span className="size-2.5 rounded-full bg-border" /><span className="size-2.5 rounded-full bg-border" /><span className="size-2.5 rounded-full bg-border" />
              <span className="ml-3 text-xs text-faint">Job tracker · alex.demo@example.com</span>
            </div>
            <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
              {PREVIEW_STAGES.map((stage) => {
                const col = apps.filter((a) => a.stage === stage).slice(0, 3);
                const meta = STAGE_META[stage];
                return (
                  <div key={stage} className={cn(stage === "offer" || stage === "assessment" ? "hidden md:block" : "")}>
                    <div className="mb-2 flex items-center gap-2 px-1 text-xs font-medium">
                      <span className={cn("size-2 rounded-full", DOTS[meta.tone])} />{meta.label}
                      <span className="text-faint">{apps.filter((a) => a.stage === stage).length}</span>
                    </div>
                    <div className="space-y-2">
                      {col.map((a) => {
                        const due = a.nextDeadline ? dueLabel(a.nextDeadline, now) : null;
                        return (
                          <div key={a.id} className="rounded-lg border border-border bg-background/60 p-3">
                            <div className="truncate text-[13px] font-semibold">{a.company}</div>
                            <div className="truncate text-xs text-muted-foreground">{a.role ?? "—"}</div>
                            <div className="mt-2 flex items-center gap-1.5 text-[10px]">
                              {due && <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-400/10 dark:text-amber-300">{due.text}</span>}
                              {needsFollowUp(a, now) && <span className="rounded bg-subtle px-1.5 py-0.5 font-medium">Follow up</span>}
                              <span className="ml-auto text-faint">{timeAgo(a.lastActivityAt, now)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-t border-border bg-surface/50">
        <div className="mx-auto max-w-6xl px-5 py-16 md:px-8">
          <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {[
              { n: "1", t: "Connect Gmail", d: "Sign in with Google. Intent scans the last 120 days for hiring emails using a narrow Gmail search, not your whole mailbox." },
              { n: "2", t: "Emails become applications", d: "A rules engine recognises 35+ hiring platforms (Greenhouse, Lever, Workday, HackerRank, LinkedIn…) and reads the company, role, stage and any deadline." },
              { n: "3", t: "The board keeps itself up to date", d: "New emails move cards forward automatically. Drag a card to correct it, add notes, and get nudged when a company goes quiet." },
            ].map((s) => (
              <li key={s.n}>
                <span className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">{s.n}</span>
                <h3 className="mt-4 font-semibold">{s.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-5 py-16 md:px-8">
        <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-3">
          {[
            { icon: Workflow, t: "Automatic stages", d: "Applied, assessment, interview, offer, rejected. Worked out from the emails themselves." },
            { icon: CalendarClock, t: "Deadline radar", d: "“Complete within 72 hours” and “expires on Dec 14” become countdowns on the card." },
            { icon: BellRing, t: "Follow-up nudges", d: "No reply in three weeks? Intent flags it and drafts a polite follow-up in Gmail." },
            { icon: Cpu, t: "Works without AI", d: "The core engine is deterministic rules, so it is fast and free. An LLM is used only when the rules are unsure." },
            { icon: Inbox, t: "A calmer inbox", d: "Every email gets a summary and a label, and the reason for the label is shown. Archive, star and triage with the keyboard." },
            { icon: Lock, t: "Private by design", d: "Full emails aren't stored. Only labels, short summaries and application details are kept, and disconnecting deletes them." },
          ].map(({ icon: Icon, t, d }) => (
            <div key={t} className="bg-surface p-6">
              <Icon className="size-5 text-brand" />
              <h3 className="mt-4 font-semibold">{t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-5 pb-20 md:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-foreground p-8 text-background md:flex-row md:items-center md:p-10">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">See your own pipeline in a minute.</h2>
            <p className="mt-1.5 text-sm opacity-70">Start with the demo, then connect Gmail when you&apos;re ready.</p>
          </div>
          <div className="flex gap-3">
            <Link href="/demo/jobs" className="inline-flex h-10 items-center gap-2 rounded-md bg-background px-4 text-sm font-medium text-foreground hover:opacity-90">
              Open demo <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-6 text-xs text-muted-foreground md:px-8">
          <Logo className="text-sm text-foreground" />
          <span>Built with Next.js, MongoDB and the Gmail API.</span>
          <div className="flex-1" />
          <Link href="/demo" className="hover:text-foreground">Demo inbox</Link>
          <Link href="/demo/jobs" className="hover:text-foreground">Demo tracker</Link>
        </div>
      </footer>
    </div>
  );
}
