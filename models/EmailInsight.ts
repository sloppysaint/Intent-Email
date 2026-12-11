import mongoose from "mongoose";

// Cached classification per message, so each email is analysed (and sent to an
// LLM, if configured) at most once. Stores derived data only, not email bodies.
const EmailInsightSchema = new mongoose.Schema(
  {
    accountId: { type: String, required: true },
    messageId: { type: String, required: true },
    rulesVersion: { type: Number, required: true },
    intent: String,
    intentReasons: [String],
    summary: String,
    aiSummary: String,
    job: { type: mongoose.Schema.Types.Mixed, default: null },
    // User removed this email's application from the tracker: never re-add it on sync.
    dismissed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

EmailInsightSchema.index({ accountId: 1, messageId: 1 }, { unique: true });

export const EmailInsightModel =
  mongoose.models.EmailInsight || mongoose.model("EmailInsight", EmailInsightSchema);
