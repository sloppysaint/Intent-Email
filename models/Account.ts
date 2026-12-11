import mongoose from "mongoose";

const AccountSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    email: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    image: { type: String },
    provider: { type: String, required: true },
    // OAuth tokens: server-side only. Never returned by any API route.
    accessToken: { type: String },
    refreshToken: { type: String },
    accessTokenExpires: { type: Number, default: 0 },
    needsReauth: { type: Boolean, default: false },
    jobsLastSyncedAt: { type: Date },
  },
  { timestamps: true }
);

export const AccountModel = mongoose.models.Account || mongoose.model("Account", AccountSchema);

/** Fields that are safe to send to the browser. */
export const PUBLIC_ACCOUNT_FIELDS = "_id email name image needsReauth jobsLastSyncedAt";
