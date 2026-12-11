"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, ArrowLeft, BriefcaseBusiness, ExternalLink, Inbox, Mail, MailOpen, RefreshCw, Search, Sparkles, Star, Trash2,
  TriangleAlert,
} from "lucide-react";
import toast from "react-hot-toast";
import { cn } from "@/lib/utils";
import { useData } from "../data";
import { Avatar, Button, EmptyState, IconButton, IntentBadge, Kbd, Skeleton, StageBadge } from "../ui/primitives";
import { INTENTS, type EmailAction, type EmailDetail, type EmailListItem, type Intent } from "@/lib/types";
import { INTENT_META, DOTS } from "@/lib/ui-meta";
import { fullDate, gmailLink, listDate } from "@/lib/format";
import { EmailFrame, PlainBody } from "./EmailFrame";

export function InboxView() {
  const { source, account } = useData();
  const [emails, setEmails] = useState<EmailListItem[] | null>(null);
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Intent | "all">("all");
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async (q: string, quiet = false) => {
    if (!account) return;
    if (!quiet) setEmails(null);
    else setRefreshing(true);
    try {
      const res = await source.emails(account._id, { q: q || undefined });
      setEmails(res.emails);
      setNextPage(res.nextPageToken);
      setLoadError(null);
    } catch (e) {
      const msg = (e as Error).message;
      // Keep what's already on screen after a failed background refresh;
      // on a first load, show an error state instead of an "empty inbox".
      if (quiet) toast.error(msg);
      else setLoadError(msg);
      setEmails((cur) => cur ?? []);
    } finally {
      setRefreshing(false);
    }
  }, [source, account]);

  useEffect(() => {
    setSelectedId(null);
    load(activeQuery);
  }, [load, activeQuery]);

  // Background refresh every 2 minutes while the tab is visible.
  useEffect(() => {
    if (source.mode === "demo") return;
    const t = setInterval(() => document.visibilityState === "visible" && load(activeQuery, true), 120_000);
    return () => clearInterval(t);
  }, [load, activeQuery, source.mode]);

  const loadMore = async () => {
    if (!account || !nextPage) return;
    setLoadingMore(true);
    try {
      const res = await source.emails(account._id, { pageToken: nextPage, q: activeQuery || undefined });
      setEmails((cur) => [...(cur || []), ...res.emails.filter((e) => !cur?.some((c) => c.id === e.id))]);
      setNextPage(res.nextPageToken);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const visible = useMemo(
    () => (emails || []).filter((e) => filter === "all" || e.intent === filter),
    [emails, filter]
  );
  const counts = useMemo(() => {
    const c = new Map<Intent, number>();
    (emails || []).forEach((e) => c.set(e.intent, (c.get(e.intent) || 0) + 1));
    return c;
  }, [emails]);

  const patchEmail = (id: string, patch: Partial<EmailListItem>) => {
    setEmails((cur) => cur?.map((e) => (e.id === id ? { ...e, ...patch } : e)) ?? cur);
    setDetail((d) => (d && d.id === id ? { ...d, ...patch } : d));
  };

  // Open an email: fetch detail and mark as read.
  useEffect(() => {
    if (!selectedId || !account) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    source.email(account._id, selectedId)
      .then((d) => !cancelled && setDetail(d))
      .catch((e) => !cancelled && toast.error((e as Error).message))
      .finally(() => !cancelled && setDetailLoading(false));
    const item = emails?.find((e) => e.id === selectedId);
    if (item?.unread) {
      patchEmail(selectedId, { unread: false });
      source.act(account._id, selectedId, "markRead").catch(() => {});
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, account, source]);

  const act = useCallback(async (id: string, action: EmailAction) => {
    if (!account || !emails) return;
    const idx = visible.findIndex((e) => e.id === id);
    const snapshot = emails;
    if (action === "archive" || action === "delete") {
      const next = visible[idx + 1] ?? visible[idx - 1];
      setEmails(emails.filter((e) => e.id !== id));
      if (selectedId === id) setSelectedId(next?.id ?? null);
    } else {
      patchEmail(id, action === "star" ? { starred: true } : action === "unstar" ? { starred: false } : { unread: action === "markUnread" });
    }
    try {
      await source.act(account._id, id, action);
      if (action === "archive") toast.success("Archived");
      if (action === "delete") toast.success("Moved to trash");
    } catch (e) {
      setEmails(snapshot);
      toast.error((e as Error).message);
    }
  }, [account, emails, visible, selectedId, source]);

  const summarize = async () => {
    if (!account || !detail) return;
    setSummarizing(true);
    try {
      const d = await source.email(account._id, detail.id, true);
      setDetail(d);
      if (!d.aiSummary) toast.error("The AI provider didn't return a summary. Try again in a minute.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSummarizing(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = visible.findIndex((x) => x.id === selectedId);
      const sel = visible[idx];
      const go = (i: number) => {
        const t = visible[Math.max(0, Math.min(visible.length - 1, i))];
        if (t) {
          setSelectedId(t.id);
          listRef.current?.querySelector(`[data-id="${t.id}"]`)?.scrollIntoView({ block: "nearest" });
        }
      };
      switch (e.key) {
        case "j": case "ArrowDown": e.preventDefault(); go(idx + 1); break;
        case "k": case "ArrowUp": e.preventDefault(); go(idx < 0 ? 0 : idx - 1); break;
        case "e": if (sel) act(sel.id, "archive"); break;
        case "#": if (sel) act(sel.id, "delete"); break;
        case "s": if (sel) act(sel.id, sel.starred ? "unstar" : "star"); break;
        case "u": if (sel) act(sel.id, sel.unread ? "markRead" : "markUnread"); break;
        case "/": e.preventDefault(); searchRef.current?.focus(); break;
        case "Escape": setSelectedId(null); break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, selectedId, act]);

  if (!account) return null;
  const intentsPresent = INTENTS.filter((i) => counts.get(i));

  return (
    <div className="flex min-h-0 flex-1">
      {/* List pane */}
      <div className={cn("flex min-h-0 w-full flex-col border-r border-border lg:w-[420px] lg:shrink-0", selectedId && "hidden lg:flex")}>
        <div className="space-y-3 border-b border-border px-4 pb-3 pt-4">
          <div className="flex items-center gap-2">
            <h1 className="flex-1 text-lg font-semibold tracking-tight">Inbox</h1>
            <IconButton label="Refresh" onClick={() => load(activeQuery, true)} disabled={refreshing}>
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            </IconButton>
          </div>
          <form
            onSubmit={(e) => { e.preventDefault(); setActiveQuery(query.trim()); }}
            className="relative"
          >
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setQuery(""); setActiveQuery(""); e.currentTarget.blur(); }
              }}
              placeholder={source.mode === "live" ? "Search Gmail (press Enter)" : "Search"}
              className="h-8 w-full rounded-md border border-border bg-surface pl-8 pr-8 text-sm placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand/30"
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2"><Kbd>/</Kbd></span>
          </form>
          <div className="scroll-quiet -mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5">
            <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label="All" count={emails?.length} />
            {intentsPresent.map((i) => (
              <FilterChip
                key={i}
                active={filter === i}
                onClick={() => setFilter(filter === i ? "all" : i)}
                label={INTENT_META[i].label}
                count={counts.get(i)}
                dot={DOTS[INTENT_META[i].tone]}
              />
            ))}
          </div>
        </div>

        <div ref={listRef} className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
          {emails === null ? (
            <ListSkeleton />
          ) : loadError && emails.length === 0 ? (
            <EmptyState
              icon={<TriangleAlert className="size-5" />}
              title="Couldn't load your inbox"
              action={<Button onClick={() => load(activeQuery)} icon={<RefreshCw className="size-3.5" />}>Try again</Button>}
            >
              {loadError}
            </EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState icon={<Inbox className="size-5" />} title={activeQuery ? "No results" : "Nothing here"}>
              {activeQuery ? `No emails match “${activeQuery}”.` : filter !== "all" ? "No emails with this label on the loaded pages." : "Your inbox is empty."}
            </EmptyState>
          ) : (
            <ul>
              {visible.map((e) => (
                <EmailRow key={e.id} email={e} selected={e.id === selectedId} onSelect={() => setSelectedId(e.id)} />
              ))}
            </ul>
          )}
          {nextPage && emails && (
            <div className="p-3">
              <Button variant="ghost" className="w-full" onClick={loadMore} loading={loadingMore}>Load more</Button>
            </div>
          )}
        </div>
        <div className="hidden items-center gap-3 border-t border-border px-4 py-2 text-[11px] text-faint lg:flex">
          <span><Kbd>j</Kbd> <Kbd>k</Kbd> move</span>
          <span><Kbd>e</Kbd> archive</span>
          <span><Kbd>s</Kbd> star</span>
          <span><Kbd>u</Kbd> unread</span>
          <span><Kbd>#</Kbd> delete</span>
        </div>
      </div>

      {/* Reading pane */}
      <div className={cn("min-h-0 min-w-0 flex-1 flex-col", selectedId ? "flex" : "hidden lg:flex")}>
        {!selectedId ? (
          <EmptyState icon={<Mail className="size-5" />} title="Select an email">
            Every email gets a summary and a label, and the reason for the label is shown. Job emails are added to your tracker.
          </EmptyState>
        ) : detailLoading && !detail ? (
          <DetailSkeleton />
        ) : detail ? (
          <ReadingPane
            email={detail}
            accountEmail={account.email}
            live={source.mode === "live"}
            jobsHref={`${source.base}/jobs`}
            onBack={() => setSelectedId(null)}
            onAct={(a) => act(detail.id, a)}
            onSummarize={summarize}
            summarizing={summarizing}
          />
        ) : null}
      </div>
    </div>
  );
}

function FilterChip({ active, onClick, label, count, dot }: { active: boolean; onClick: () => void; label: string; count?: number; dot?: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors",
        active ? "border-foreground/80 bg-foreground text-background" : "border-border bg-surface text-muted-foreground hover:text-foreground"
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full", dot)} />}
      {label}
      {count !== undefined && <span className={cn("tabular-nums", active ? "opacity-70" : "text-faint")}>{count}</span>}
    </button>
  );
}

function EmailRow({ email, selected, onSelect }: { email: EmailListItem; selected: boolean; onSelect: () => void }) {
  return (
    <li data-id={email.id}>
      <button
        onClick={onSelect}
        className={cn(
          "relative block w-full border-b border-border/70 px-4 py-3 text-left transition-colors",
          selected ? "bg-brand-soft/70" : "hover:bg-subtle/60"
        )}
      >
        {selected && <span className="absolute inset-y-0 left-0 w-0.5 bg-brand" />}
        <div className="flex items-baseline gap-2">
          {email.unread && <span className="size-1.5 shrink-0 -translate-y-0.5 rounded-full bg-brand" aria-label="Unread" />}
          <span className={cn("min-w-0 flex-1 truncate text-sm", email.unread ? "font-semibold" : "font-medium text-foreground/85")}>
            {email.fromName}
          </span>
          {email.starred && <Star className="size-3 shrink-0 fill-amber-400 text-amber-400" />}
          <span className="shrink-0 text-xs tabular-nums text-faint">{listDate(email.date)}</span>
        </div>
        <div className={cn("mt-0.5 truncate text-[13px]", email.unread ? "font-medium" : "text-foreground/80")}>{email.subject}</div>
        <div className="mt-0.5 line-clamp-1 text-[13px] text-muted-foreground">{email.summary || email.snippet}</div>
        <div className="mt-1.5 flex items-center gap-1.5">
          <IntentBadge intent={email.intent} />
          {email.job?.stage && <StageBadge stage={email.job.stage} />}
          {email.job?.company && <span className="truncate text-[11px] text-faint">{email.job.company}</span>}
        </div>
      </button>
    </li>
  );
}

function ReadingPane({
  email, accountEmail, live, jobsHref, onBack, onAct, onSummarize, summarizing,
}: {
  email: EmailDetail;
  accountEmail: string;
  live: boolean;
  jobsHref: string;
  onBack: () => void;
  onAct: (a: EmailAction) => void;
  onSummarize: () => void;
  summarizing: boolean;
}) {
  return (
    <>
      <div className="flex items-center gap-0.5 border-b border-border px-3 py-2">
        <IconButton label="Back" onClick={onBack} className="lg:hidden"><ArrowLeft className="size-4" /></IconButton>
        <IconButton label="Archive (e)" onClick={() => onAct("archive")}><Archive className="size-4" /></IconButton>
        <IconButton label="Delete (#)" onClick={() => onAct("delete")}><Trash2 className="size-4" /></IconButton>
        <IconButton label={email.unread ? "Mark read (u)" : "Mark unread (u)"} onClick={() => onAct(email.unread ? "markRead" : "markUnread")}>
          {email.unread ? <MailOpen className="size-4" /> : <Mail className="size-4" />}
        </IconButton>
        <IconButton label={email.starred ? "Unstar (s)" : "Star (s)"} onClick={() => onAct(email.starred ? "unstar" : "star")}>
          <Star className={cn("size-4", email.starred && "fill-amber-400 text-amber-400")} />
        </IconButton>
        <div className="flex-1" />
        {live && (
          <a href={gmailLink(accountEmail, email.id)} target="_blank" rel="noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-subtle hover:text-foreground">
            Open in Gmail <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        <article className="mx-auto max-w-3xl px-5 py-6 md:px-8">
          <h2 className="text-xl font-semibold leading-snug tracking-tight">{email.subject}</h2>
          <div className="mt-4 flex items-center gap-3">
            <Avatar name={email.fromName} size={36} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{email.fromName} <span className="font-normal text-muted-foreground">&lt;{email.fromEmail}&gt;</span></div>
              <div className="text-xs text-muted-foreground">{fullDate(email.date)}</div>
            </div>
          </div>

          {/* Insight */}
          <section className="mt-5 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center gap-2">
              <IntentBadge intent={email.intent} />
              {email.job?.stage && <StageBadge stage={email.job.stage} />}
              <div className="flex-1" />
              {email.aiAvailable && !email.aiSummary && (
                <Button size="sm" variant="ghost" onClick={onSummarize} loading={summarizing} icon={<Sparkles className="size-3.5" />}>
                  Summarize with AI
                </Button>
              )}
            </div>
            <p className="mt-3 text-sm leading-relaxed">
              {email.aiSummary ? (
                <><span className="mr-1.5 inline-flex items-center gap-1 text-xs font-medium text-brand"><Sparkles className="size-3" />AI</span>{email.aiSummary}</>
              ) : (
                email.summary
              )}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/70">Why “{INTENT_META[email.intent].label}”:</span> {email.intentReasons.join(" · ")}
            </p>
            {email.job?.company && (
              <Link href={jobsHref} className="mt-3 flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-[13px] hover:brightness-[0.98]">
                <BriefcaseBusiness className="size-4 text-brand" />
                <span className="flex-1">Tracked as <b>{email.job.company}</b>{email.job.role ? ` · ${email.job.role}` : ""}</span>
                <span className="text-xs text-muted-foreground">Open tracker →</span>
              </Link>
            )}
          </section>

          <div className="mt-5">
            {email.bodyHtml ? <EmailFrame html={email.bodyHtml} /> : <PlainBody text={email.bodyText} />}
          </div>
        </article>
      </div>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="divide-y divide-border/70">
      {Array.from({ length: 9 }).map((_, i) => (
        <div key={i} className="space-y-2 px-4 py-3.5">
          <div className="flex justify-between"><Skeleton className="h-3.5 w-32" /><Skeleton className="h-3 w-10" /></div>
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-8 py-8">
      <Skeleton className="h-6 w-2/3" />
      <div className="flex gap-3"><Skeleton className="size-9 rounded-full" /><div className="space-y-2"><Skeleton className="h-3.5 w-48" /><Skeleton className="h-3 w-32" /></div></div>
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}
