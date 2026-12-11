import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth";
import { connectToDatabase } from "./mongodb";
import { logger } from "./logger";

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Returns the signed-in user's id (and connects to MongoDB), or throws 401. */
export async function requireUser(): Promise<string> {
  const session = await getServerSession(authOptions);
  if (!session?.userId) throw new HttpError(401, "Not signed in");
  await connectToDatabase();
  return session.userId;
}

/** Wraps a route handler so thrown HttpErrors become JSON responses. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
      }
      logger.error("Unhandled API error", err);
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}
