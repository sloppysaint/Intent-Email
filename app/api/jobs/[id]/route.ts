import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, route } from "@/lib/http";
import { JobApplicationModel, toJobDTO } from "@/models/JobApplication";
import { EmailInsightModel } from "@/models/EmailInsight";
import { JOB_STAGES, type JobStage } from "@/lib/types";
import { recompute } from "@/lib/jobs/merge";

type Ctx = { params: Promise<{ id: string }> };

async function load(userId: string, id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, "Invalid id");
  const doc = await JobApplicationModel.findOne({ _id: id, userId });
  if (!doc) throw new HttpError(404, "Application not found");
  return doc;
}

// PATCH /api/jobs/:id  { stage?, stageLocked?, notes?, archived?, company?, role? }
export const PATCH = route(async (req: NextRequest, { params }: Ctx) => {
  const userId = await requireUser();
  const { id } = await params;
  const doc = await load(userId, id);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const set: Record<string, unknown> = {};
  if (typeof body.stage === "string") {
    if (!JOB_STAGES.includes(body.stage as JobStage)) throw new HttpError(400, "Invalid stage");
    set.stage = body.stage;
    set.stageLocked = true; // a manual move overrides automatic detection
  }
  if (body.stageLocked === false) {
    set.stageLocked = false;
    set.stage = recompute({ ...toJobDTO(doc), stageLocked: false }).stage;
  }
  if (typeof body.notes === "string") set.notes = body.notes.slice(0, 5000);
  if (typeof body.archived === "boolean") set.archived = body.archived;
  if (typeof body.company === "string" && body.company.trim()) set.company = body.company.trim().slice(0, 80);
  if (typeof body.role === "string") set.role = body.role.trim().slice(0, 100) || null;

  const updated = await JobApplicationModel.findOneAndUpdate({ _id: id, userId }, { $set: set }, { new: true });
  return NextResponse.json(toJobDTO(updated));
});

export const DELETE = route(async (_req: NextRequest, { params }: Ctx) => {
  const userId = await requireUser();
  const { id } = await params;
  const doc = await load(userId, id);
  // Remember the user's correction so the next sync doesn't recreate this application.
  await EmailInsightModel.updateMany(
    { accountId: doc.accountId, messageId: { $in: doc.events.map((e: { messageId: string }) => e.messageId) } },
    { $set: { job: null, dismissed: true } }
  );
  await JobApplicationModel.deleteOne({ _id: id, userId });
  return NextResponse.json({ ok: true });
});
