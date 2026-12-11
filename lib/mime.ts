// Builds a plain-text RFC 5322 message for the Gmail API (`raw`, base64url-encoded).

const CRLF = "\r\n";

/** Encodes a header value only when it isn't plain ASCII (RFC 2047). */
function encodeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

export const EMAIL_RE = /^[^\s@<>",;:()]+@[^\s@<>",;:()]+\.[a-z]{2,}$/i;

export function buildPlainTextMessage(m: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string | null;
  references?: string | null;
}): string {
  if (m.to && !EMAIL_RE.test(m.to)) throw new Error("Invalid recipient address");
  const headers = [
    ...(m.to ? [`To: ${m.to}`] : []),
    `Subject: ${encodeHeader(m.subject)}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${encodeHeader(m.inReplyTo)}`] : []),
    ...(m.references || m.inReplyTo ? [`References: ${encodeHeader(`${m.references ?? ""} ${m.inReplyTo ?? ""}`.trim())}`] : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  const body = Buffer.from(m.body.replace(/\r?\n/g, CRLF), "utf8").toString("base64").replace(/.{76}/g, `$&${CRLF}`);
  return Buffer.from(headers.join(CRLF) + CRLF + CRLF + body, "utf8").toString("base64url");
}
