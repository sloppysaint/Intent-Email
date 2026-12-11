import "server-only";
import { AccountModel } from "@/models/Account";
import type { EmailAction, RawEmail } from "./types";
import { htmlToText, parseFromHeader } from "./text";
import { HttpError } from "./http";
import { logger } from "./logger";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AccountDoc = any;

export async function getOwnedAccount(userId: string, accountId: string): Promise<AccountDoc> {
  if (!/^[a-f0-9]{24}$/i.test(accountId)) throw new HttpError(400, "Invalid account id");
  const account = await AccountModel.findOne({ _id: accountId, userId });
  if (!account) throw new HttpError(404, "Account not found");
  return account;
}

async function refresh(account: AccountDoc): Promise<string> {
  if (!account.refreshToken) {
    await AccountModel.updateOne({ _id: account._id }, { $set: { needsReauth: true } });
    throw new HttpError(401, "Please reconnect this Gmail account", { requiresReauth: true });
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token",
      refresh_token: account.refreshToken,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === "invalid_grant") {
      await AccountModel.updateOne({ _id: account._id }, { $set: { needsReauth: true }, $unset: { refreshToken: 1 } });
      throw new HttpError(401, "Google access was revoked or expired. Please reconnect this account.", { requiresReauth: true });
    }
    throw new HttpError(502, "Could not refresh Google access token");
  }
  account.accessToken = data.access_token;
  account.accessTokenExpires = Date.now() + data.expires_in * 1000;
  await AccountModel.updateOne(
    { _id: account._id },
    {
      $set: {
        accessToken: data.access_token,
        accessTokenExpires: account.accessTokenExpires,
        needsReauth: false,
        ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
      },
    }
  );
  return data.access_token;
}

async function token(account: AccountDoc): Promise<string> {
  if (account.accessToken && account.accessTokenExpires > Date.now() + 60_000) return account.accessToken;
  return refresh(account);
}

export async function gmail<T = unknown>(account: AccountDoc, path: string, init: RequestInit = {}): Promise<T> {
  const call = async (t: string) =>
    fetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...(init.headers || {}) },
    });
  let res = await call(await token(account));
  if (res.status === 401) res = await call(await refresh(account));

  // Gmail limits how fast one mailbox can be read and answers 429, or 403 with
  // reason "rateLimitExceeded"/"userRateLimitExceeded". Back off and retry.
  for (let attempt = 0; attempt < 3 && !res.ok; attempt++) {
    const text = await res.clone().text().catch(() => "");
    const limited = res.status === 429 || (res.status === 403 && /rateLimitExceeded|userRateLimitExceeded|concurrent/i.test(text));
    if (!limited && res.status < 500) break;
    const retryAfter = Number(res.headers.get("retry-after"));
    const delay = retryAfter > 0 ? retryAfter * 1000 : 300 * 2 ** attempt + Math.random() * 200;
    await new Promise((r) => setTimeout(r, Math.min(delay, 1500))); // keep worst case ~3s per call
    res = await call(await token(account));
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 429 || (res.status === 403 && /rateLimitExceeded/i.test(text))) {
      throw new HttpError(429, "Gmail is rate-limiting requests right now. Try again in a minute.");
    }
    if (res.status === 403) throw new HttpError(403, "Gmail permission denied. Reconnect and allow Gmail access.", { requiresReauth: true });
    if (res.status === 404) throw new HttpError(404, "Email not found");
    throw new HttpError(502, `Gmail API error ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Message parsing
// ---------------------------------------------------------------------------

interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

const decode = (data?: string) => (data ? Buffer.from(data, "base64url").toString("utf8") : "");

function walk(part: GmailPart | undefined, out: { text: string; html: string; invite: boolean }) {
  if (!part) return;
  const mt = (part.mimeType || "").toLowerCase();
  if (mt === "text/plain" && !part.filename && !out.text) out.text = decode(part.body?.data);
  else if (mt === "text/html" && !part.filename && !out.html) out.html = decode(part.body?.data);
  else if (mt === "text/calendar" || /\.ics$/i.test(part.filename || "")) out.invite = true;
  part.parts?.forEach((p) => walk(p, out));
}

export function parseMessage(m: GmailMessage): RawEmail & { bodyHtml: string | null } {
  const headers = m.payload?.headers || [];
  const h = (name: string) => headers.find((x) => x.name.toLowerCase() === name.toLowerCase())?.value || "";
  const parts = { text: "", html: "", invite: false };
  walk(m.payload, parts);
  const from = h("From");
  const { name, email } = parseFromHeader(from);
  const dateMs = Number(m.internalDate) || Date.parse(h("Date")) || Date.now();
  return {
    id: m.id,
    threadId: m.threadId,
    from,
    fromName: name,
    fromEmail: email,
    to: h("To"),
    subject: h("Subject") || "(no subject)",
    date: new Date(dateMs).toISOString(),
    snippet: htmlToText(m.snippet || ""),
    bodyText: parts.text || htmlToText(parts.html) || htmlToText(m.snippet || ""),
    bodyHtml: parts.html || null,
    labelIds: m.labelIds || [],
    listUnsubscribe: h("List-Unsubscribe") || undefined,
    hasCalendarInvite: parts.invite,
  };
}

export async function listMessageIds(
  account: AccountDoc,
  opts: { q?: string; labelIds?: string[]; pageToken?: string; maxResults?: number }
): Promise<{ ids: string[]; nextPageToken?: string }> {
  const params = new URLSearchParams({ maxResults: String(opts.maxResults ?? 25) });
  if (opts.q) params.set("q", opts.q);
  if (opts.pageToken) params.set("pageToken", opts.pageToken);
  opts.labelIds?.forEach((l) => params.append("labelIds", l));
  const data = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(account, `/messages?${params}`);
  return { ids: (data.messages || []).map((m) => m.id), nextPageToken: data.nextPageToken };
}

/**
 * Fetches full messages with bounded concurrency (Gmail allows ~50 messages.get per
 * second per user, shared between the inbox and a running sync).
 * A single broken message is skipped, but if most fail the error is thrown so the
 * caller never mistakes a failed load for an empty mailbox.
 * With `partial`, being rate-limited returns what was loaded so far (`limited: true`)
 * instead of throwing, so long jobs like a sync can keep their progress.
 */
export async function getMessages(account: AccountDoc, ids: string[], concurrency = 5) {
  return (await getMessagesPartial(account, ids, concurrency, false)).messages;
}

export async function getMessagesPartial(account: AccountDoc, ids: string[], concurrency = 5, partial = true) {
  const out: (ReturnType<typeof parseMessage> | null)[] = new Array(ids.length).fill(null);
  let firstError: unknown = null;
  let failed = 0;
  let rateLimited = 0;
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, ids.length) }, async () => {
      while (i < ids.length) {
        // Rate-limited even after retries: stop hammering Gmail and report it.
        if (rateLimited >= 3) return;
        const idx = i++;
        try {
          out[idx] = parseMessage(await gmail<GmailMessage>(account, `/messages/${ids[idx]}?format=full`));
        } catch (e) {
          if (e instanceof HttpError && e.status === 401) throw e;
          if (e instanceof HttpError && e.status === 429) rateLimited++;
          failed++;
          firstError ??= e;
          logger.warn(`Gmail: failed to load message ${ids[idx]}:`, e instanceof Error ? e.message : e);
        }
      }
    })
  );
  const messages = out.filter((m): m is NonNullable<typeof m> => m !== null);
  if (partial && rateLimited > 0 && messages.length) return { messages, limited: true };
  if (rateLimited >= 3 || (ids.length && failed > ids.length / 2)) throw firstError;
  return { messages, limited: false };
}

export async function modifyMessage(account: AccountDoc, id: string, action: EmailAction) {
  if (!/^[a-zA-Z0-9]+$/.test(id)) throw new HttpError(400, "Invalid message id");
  if (action === "delete") return gmail(account, `/messages/${id}/trash`, { method: "POST" });
  const body: Record<EmailAction, { addLabelIds?: string[]; removeLabelIds?: string[] }> = {
    markRead: { removeLabelIds: ["UNREAD"] },
    markUnread: { addLabelIds: ["UNREAD"] },
    star: { addLabelIds: ["STARRED"] },
    unstar: { removeLabelIds: ["STARRED"] },
    archive: { removeLabelIds: ["INBOX"] },
    delete: {},
  };
  if (!body[action]) throw new HttpError(400, "Invalid action");
  return gmail(account, `/messages/${id}/modify`, { method: "POST", body: JSON.stringify(body[action]) });
}
