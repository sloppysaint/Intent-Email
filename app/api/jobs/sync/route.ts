import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, route } from "@/lib/http";
import { getOwnedAccount } from "@/lib/gmail";
import { syncJobs } from "@/lib/insights";

export const maxDuration = 60;

// POST /api/jobs/sync  { accountId, days? }
export const POST = route(async (req: NextRequest) => {
  const userId = await requireUser();
  const { accountId, days } = (await req.json().catch(() => ({}))) as { accountId?: string; days?: number };
  if (!accountId) throw new HttpError(400, "Missing accountId");
  const account = await getOwnedAccount(userId, accountId);
  const window = Math.min(Math.max(Number(days) || 120, 7), 365);
  const result = await syncJobs(userId, account, window);
  return NextResponse.json(result);
});
