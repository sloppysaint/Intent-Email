import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/http";
import { LINK_COOKIE, makeLinkToken } from "@/lib/auth";

// Called right before "Add another account": remembers (for 10 minutes, signed)
// which user the next Google sign-in should be attached to.
export const POST = route(async () => {
  const userId = await requireUser();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(LINK_COOKIE, makeLinkToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  return res;
});
