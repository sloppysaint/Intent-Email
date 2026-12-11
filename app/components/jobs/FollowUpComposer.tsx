"use client";

import { useMemo, useState } from "react";
import { Check, Copy, CornerUpLeft, ExternalLink, Info, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../ui/primitives";
import type { JobApplication } from "@/lib/types";
import { composeFollowUp } from "@/lib/jobs/followup";
import type { FollowUpRequest } from "../data";

const field =
  "w-full rounded-md border border-border bg-background px-2.5 text-[13px] placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand/30";

export function FollowUpComposer({
  job, senderName, demo, onSave, onClose,
}: {
  job: JobApplication;
  senderName: string;
  demo: boolean;
  onSave: (req: FollowUpRequest) => Promise<{ draftUrl: string | null }>;
  onClose: () => void;
}) {
  // Written once when the composer opens; later edits to the job don't overwrite the user's text.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const draft = useMemo(() => composeFollowUp(job, { senderName }), [job.id]);
  const [to, setTo] = useState(draft?.to ?? "");
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!draft) return null;
  const replying = draft.replyTo && to.trim().toLowerCase() === draft.to.toLowerCase();

  const save = async () => {
    setState("saving");
    setError(null);
    try {
      const r = await onSave({ to: to.trim(), subject: subject.trim(), body, replyToMessageId: replying ? draft.replyTo!.messageId : null });
      setDraftUrl(r.draftUrl);
      setState("saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the draft");
      setState("idle");
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(body).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (state === "saved") {
    return (
      <div className="mt-4 rounded-lg border border-border p-3 text-[13px]" role="status">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
            <Check className="size-3" strokeWidth={3} />
          </span>
          <div className="flex-1">
            <div className="font-medium">{demo ? "Draft ready" : "Saved to your Gmail drafts"}</div>
            <div className="text-muted-foreground">
              {demo
                ? "In the demo nothing is saved to Gmail. With your account, the draft appears in Gmail ready to review and send."
                : "Nothing has been sent. Review it in Gmail and press send when you're happy. We'll stop reminding you about this one for now."}
            </div>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          {draftUrl && (
            <a
              href={draftUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-brand px-2.5 text-[13px] font-medium text-brand-foreground hover:brightness-110"
            >
              Open draft in Gmail <ExternalLink className="size-3.5" />
            </a>
          )}
          <Button size="sm" variant={draftUrl ? "ghost" : "secondary"} onClick={onClose}>Done</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-border p-3 text-[13px]">
      <div className="mb-2.5 flex items-center justify-between">
        <h4 className="font-medium">{draft.kind === "feedback" ? "Ask for feedback" : "Follow-up email"}</h4>
        <span className="text-xs text-muted-foreground">Saved as a draft, never sent</span>
      </div>

      <label className="block">
        <span className="sr-only">To</span>
        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-xs text-muted-foreground">To</span>
          <input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="recruiter@company.com"
            type="email"
            className={cn(field, "h-8")}
          />
        </div>
      </label>
      {replying && (
        <p className="ml-14 mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <CornerUpLeft className="size-3 shrink-0" />
          <span className="truncate">Replies in the thread with {draft.toName || draft.to}</span>
        </p>
      )}
      <label className="mt-2 flex items-center gap-2">
        <span className="w-12 shrink-0 text-xs text-muted-foreground">Subject</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} className={cn(field, "h-8")} />
      </label>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={11}
        aria-label="Message"
        className={cn(field, "mt-2 resize-y py-2 leading-relaxed")}
      />

      {draft.note && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" /> {draft.note}
        </p>
      )}
      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}

      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} loading={state === "saving"} disabled={!subject.trim() || !body.trim()} onClick={save}>
          Save as Gmail draft
        </Button>
        <Button size="sm" icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} className="ml-auto">Cancel</Button>
      </div>
    </div>
  );
}
