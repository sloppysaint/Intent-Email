import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { cookies } from "next/headers";
import crypto from "crypto";
import { connectToDatabase } from "./mongodb";
import { AccountModel } from "@/models/Account";
import { logger } from "./logger";

// ---------------------------------------------------------------------------
// "Add another Gmail account" support.
// Signing in with a second Google account creates a brand-new JWT, so before
// redirecting to Google the client calls /api/accounts/link, which stores a
// short-lived signed cookie with the current userId. The jwt callback below
// reads it and attaches the new mailbox to the existing user.
// ---------------------------------------------------------------------------

export const LINK_COOKIE = "ie_link";

function sign(value: string): string {
  return crypto.createHmac("sha256", process.env.NEXTAUTH_SECRET!).update(value).digest("base64url");
}

export function makeLinkToken(userId: string): string {
  const payload = `${userId}.${Date.now() + 10 * 60 * 1000}`;
  return `${payload}.${sign(payload)}`;
}

function readLinkToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, exp, mac] = parts;
  const expected = sign(`${userId}.${exp}`);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now()) return null;
  return userId;
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "openid email profile https://www.googleapis.com/auth/gmail.modify",
          access_type: "offline",
          prompt: "consent select_account",
        },
      },
    }),
  ],
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  callbacks: {
    async jwt({ token, account, user }) {
      if (account && user?.email) {
        // Fresh Google sign-in: store tokens server-side only (never in the JWT/session).
        try {
          await connectToDatabase();
          const email = user.email.toLowerCase();
          let linkUserId: string | null = null;
          try {
            const jar = await cookies();
            linkUserId = readLinkToken(jar.get(LINK_COOKIE)?.value);
            if (linkUserId) jar.delete(LINK_COOKIE);
          } catch {
            // No request cookie store available; treat as a normal sign-in.
          }

          const existing = await AccountModel.findOne({ email });
          const userId = linkUserId || existing?.userId || token.sub!;

          await AccountModel.findOneAndUpdate(
            { email },
            {
              $set: {
                userId,
                email,
                name: user.name || email,
                image: user.image,
                provider: account.provider,
                accessToken: account.access_token!,
                accessTokenExpires: account.expires_at ? account.expires_at * 1000 : Date.now() + 3600e3,
                needsReauth: false,
                // Google only returns a refresh token on consent; keep the old one otherwise.
                ...(account.refresh_token ? { refreshToken: account.refresh_token } : {}),
              },
            },
            { upsert: true, new: true }
          );
          token.userId = userId;
          token.email = email;
          token.activeEmail = email;
        } catch (error) {
          logger.error("Error saving account", error);
          token.error = "account_save_error";
        }
      }
      return token;
    },

    async session({ session, token }) {
      session.userId = token.userId as string | undefined;
      session.activeEmail = token.activeEmail as string | undefined;
      if (token.error) session.error = token.error as string;
      return session;
    },
  },
  pages: { signIn: "/", error: "/" },
};
