import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, route } from "@/lib/http";
import { getOwnedAccount } from "@/lib/gmail";
import { JobApplicationModel, toJobDTO } from "@/models/JobApplication";

// GET /api/jobs?accountId=…
export const GET = route(async (req: NextRequest) => {
  const userId = await requireUser();
  const accountId = new URL(req.url).searchParams.get("accountId");
  if (!accountId) throw new HttpError(400, "Missing accountId");
  const account = await getOwnedAccount(userId, accountId);
  const docs = await JobApplicationModel.find({ userId, accountId }).sort({ lastActivityAt: -1 }).lean();
  return NextResponse.json({
    jobs: docs.map(toJobDTO),
    lastSyncedAt: account.jobsLastSyncedAt ?? null,
  });
});
