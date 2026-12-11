import { NextRequest, NextResponse } from "next/server";
import { AccountModel, PUBLIC_ACCOUNT_FIELDS } from "@/models/Account";
import { EmailInsightModel } from "@/models/EmailInsight";
import { JobApplicationModel } from "@/models/JobApplication";
import { HttpError, requireUser, route } from "@/lib/http";

// List the signed-in user's connected Gmail accounts (no tokens).
export const GET = route(async () => {
  const userId = await requireUser();
  const accounts = await AccountModel.find({ userId }).select(PUBLIC_ACCOUNT_FIELDS).sort({ createdAt: 1 }).lean();
  return NextResponse.json(accounts);
});

// Disconnect an account and delete everything derived from it.
export const DELETE = route(async (req: NextRequest) => {
  const userId = await requireUser();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Missing id");
  const account = await AccountModel.findOneAndDelete({ _id: id, userId });
  if (!account) throw new HttpError(404, "Account not found");
  await Promise.all([
    EmailInsightModel.deleteMany({ accountId: id }),
    JobApplicationModel.deleteMany({ userId, accountId: id }),
  ]);
  return NextResponse.json({ ok: true });
});
