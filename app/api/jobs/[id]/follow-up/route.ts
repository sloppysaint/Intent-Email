import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, route } from "@/lib/http";
import { JobApplicationModel, toJobDTO } from "@/models/JobApplication";
import { getOwnedAccount, gmail } from "@/lib/gmail";
import { buildPlainTextMessage, EMAIL_RE } from "@/lib/mime";

type Ctx = { params: Promise<{ id: string }> };

interface Body {
  to?: unknown;
  subject?: unknown;
  body?: unknown;
  replyToMessageId?: unknown;
}

// POST /api/jobs/:id/follow-up  { to, subject, body, replyToMessageId? }
// Saves the follow-up as a Gmail draft (never sends it) in the same thread as the
// email it replies to, and records the follow-up so the reminder is snoozed.
export const POST = route(async (req: NextRequest, { params }: Ctx) => {
  const userId = await requireUser();
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, "Invalid id");
  const doc = await JobApplicationModel.findOne({ _id: id, userId });
  if (!doc) throw new HttpError(404, "Application not found");
  const job = toJobDTO(doc);

  const b = (await req.json().catch(() => ({}))) as Body;
  const to = typeof b.to === "string" ? b.to.trim() : "";
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 300) : "";
  const text = typeof b.body === "string" ? b.body.slice(0, 20_000) : "";
  if (to && !EMAIL_RE.test(to)) throw new HttpError(400, "That email address doesn't look right");
  if (!subject || !text.trim()) throw new HttpError(400, "Subject and message are required");

  // Only reply to an email that belongs to this application.
  const replyEvent = typeof b.replyToMessageId === "string"
    ? job.events.find((e) => e.messageId === b.replyToMessageId)
    : undefined;
  if (b.replyToMessageId && !replyEvent) throw new HttpError(400, "Unknown email to reply to");

  const account = await getOwnedAccount(userId, job.accountId);

  let inReplyTo: string | null = null;
  let references: string | null = null;
  if (replyEvent) {
    const meta = await gmail<{ payload?: { headers?: { name: string; value: string }[] } }>(
      account,
      `/messages/${replyEvent.messageId}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`
    ).catch(() => null);
    const h = (n: string) => meta?.payload?.headers?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? null;
    inReplyTo = h("Message-ID");
    references = h("References");
  }

  const raw = buildPlainTextMessage({ to, subject, body: text, inReplyTo, references });
  const draft = await gmail<{ id: string; message: { id: string; threadId: string } }>(account, "/drafts", {
    method: "POST",
    body: JSON.stringify({ message: { raw, ...(replyEvent ? { threadId: replyEvent.threadId } : {}) } }),
  });

  const updated = await JobApplicationModel.findOneAndUpdate(
    { _id: id, userId },
    { $set: { followedUpAt: new Date().toISOString() } },
    { new: true }
  );

  return NextResponse.json({
    job: toJobDTO(updated),
    draftUrl: `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account.email)}#drafts?compose=${draft.message.id}`,
  });
});
