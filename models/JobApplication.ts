import mongoose from "mongoose";
import type { JobApplication } from "@/lib/types";

const EventSchema = new mongoose.Schema(
  {
    messageId: String,
    threadId: String,
    date: String,
    stage: String,
    subject: String,
    fromName: String,
    fromEmail: String,
    summary: String,
    deadline: String,
  },
  { _id: false }
);

const JobApplicationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    accountId: { type: String, required: true, index: true },
    company: { type: String, required: true },
    companyKey: { type: String, required: true },
    role: String,
    stage: { type: String, required: true },
    stageLocked: { type: Boolean, default: false },
    appliedAt: String,
    lastActivityAt: String,
    nextDeadline: String,
    ats: String,
    notes: { type: String, default: "" },
    archived: { type: Boolean, default: false },
    followedUpAt: String,
    events: [EventSchema],
  },
  { timestamps: true }
);

export const JobApplicationModel =
  mongoose.models.JobApplication || mongoose.model("JobApplication", JobApplicationSchema);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toJobDTO(doc: any): JobApplication {
  const o = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    id: String(o._id),
    accountId: o.accountId,
    company: o.company,
    companyKey: o.companyKey,
    role: o.role ?? null,
    stage: o.stage,
    stageLocked: !!o.stageLocked,
    appliedAt: o.appliedAt,
    lastActivityAt: o.lastActivityAt,
    nextDeadline: o.nextDeadline ?? null,
    ats: o.ats ?? null,
    notes: o.notes ?? "",
    archived: !!o.archived,
    followedUpAt: o.followedUpAt ?? null,
    events: (o.events || []).map((e: JobApplication["events"][number]) => ({
      messageId: e.messageId,
      threadId: e.threadId,
      date: e.date,
      stage: e.stage ?? null,
      subject: e.subject,
      fromName: e.fromName,
      fromEmail: e.fromEmail,
      summary: e.summary,
      deadline: e.deadline ?? null,
    })),
  };
}
