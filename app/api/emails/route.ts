import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, route } from "@/lib/http";
import { getMessages, getOwnedAccount, listMessageIds } from "@/lib/gmail";
import { getInsights, toListItem } from "@/lib/insights";

export const maxDuration = 30;

// GET /api/emails?accountId=…&pageToken=…&q=…
export const GET = route(async (req: NextRequest) => {
  const userId = await requireUser();
  const sp = new URL(req.url).searchParams;
  const accountId = sp.get("accountId");
  if (!accountId) throw new HttpError(400, "Missing accountId");
  const account = await getOwnedAccount(userId, accountId);

  const q = sp.get("q")?.slice(0, 200) || undefined;
  const { ids, nextPageToken } = await listMessageIds(account, {
    labelIds: q ? undefined : ["INBOX"],
    q,
    pageToken: sp.get("pageToken") || undefined,
    maxResults: 25,
  });
  const emails = await getMessages(account, ids);
  const { insights } = await getInsights(accountId, emails);

  return NextResponse.json({
    emails: emails.map((e) => toListItem(e, insights.get(e.id)!)),
    nextPageToken: nextPageToken ?? null,
  });
});
