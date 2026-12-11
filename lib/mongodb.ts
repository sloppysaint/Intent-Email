import mongoose from "mongoose";
import { logger } from "./logger";

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

// Reuse one connection across hot reloads and serverless invocations.
const globalForMongo = globalThis as unknown as { _mongoose?: Cache };
const cached: Cache = (globalForMongo._mongoose ??= { conn: null, promise: null });

export async function connectToDatabase() {
  if (cached.conn) return cached.conn;

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Add it to .env.local (see .env.example).");

  cached.promise ??= mongoose
    .connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 10_000, family: 4 })
    .catch((error) => {
      cached.promise = null;
      logger.error("MongoDB connection error", error instanceof Error ? error.message : error);
      throw error;
    });

  cached.conn = await cached.promise;
  return cached.conn;
}
