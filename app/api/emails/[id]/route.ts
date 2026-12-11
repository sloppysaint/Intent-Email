import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, route } from "@/lib/http";
import { getMessages, getOwnedAccount, modifyMessage } from "@/lib/gmail";
import { getInsights, toListItem } from "@/lib/insights";
import { EmailInsightModel } from "@/models/EmailInsight";
import { summarizeEmail } from "@/lib/jobs/refine";
import { llmAvailable } from "@/lib/llm";
import type { EmailAction, EmailDetail } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/emails/:id?accountId=…&ai=1 — full message, plus an AI summary when requested.
export const GET = route(async (req: NextRequest, { params }: Ctx) => {
  const userId = await requireUser();
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const accountId = sp.get("accountId");
  if (!accountId) throw new HttpError(400, "Missing accountId");
  const account = await getOwnedAccount(userId, accountId);

  const [email] = await getMessages(account, [id], 1);
  if (!email) throw new HttpError(404, "Email not found");
  const { insights } = await getInsights(accountId, [email]);
  const ins = insights.get(id)!;

  let aiSummary = (ins as { aiSummary?: string }).aiSummary || null;
  if (!aiSummary && sp.get("ai") === "1" && llmAvailable()) {
    aiSummary = await summarizeEmail(email);
    if (aiSummary) await EmailInsightModel.updateOne({ accountId, messageId: id }, { $set: { aiSummary } });
  }

  const detail: EmailDetail = {
    ...toListItem(email, ins),
    summary: ins.summary,
    to: email.to,
    bodyHtml: email.bodyHtml,
    bodyText: email.bodyText,
    aiSummary,
    aiAvailable: llmAvailable(),
  };
  return NextResponse.json(detail);
});

// POST /api/emails/:id  { accountId, action }
export const POST = route(async (req: NextRequest, { params }: Ctx) => {
  const userId = await requireUser();
  const { id } = await params;
  const { accountId, action } = (await req.json().catch(() => ({}))) as { accountId?: string; action?: EmailAction };
  if (!accountId || !action) throw new HttpError(400, "Missing accountId or action");
  const account = await getOwnedAccount(userId, accountId);
  await modifyMessage(account, id, action);
  return NextResponse.json({ ok: true });
});
