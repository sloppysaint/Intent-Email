// Text helpers that work in both Node and the browser (no DOM APIs).

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&zwnj;": "",
  "&#8203;": "",
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&(nbsp|amp|lt|gt|quot|apos|zwnj);|&#39;|&#8203;/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

const SKIP_SENTENCE =
  /^(hi|hello|hey|dear|greetings|good (morning|afternoon|evening))\b|^(thanks|thank you|best|regards|cheers|sincerely)[,!.]?$|unsubscribe|view (this|it) in (your )?browser|privacy policy|all rights reserved|©/i;

/**
 * Cheap extractive summary: the first one or two meaningful sentences.
 * Used whenever no LLM is configured, so the app always shows something useful.
 */
export function extractiveSummary(text: string, maxLen = 220): string {
  const cleaned = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^>/.test(l) && !/^on .+ wrote:$/i.test(l))
    .join(" ")
    // links and tracking parameters ("lang=en&lipi=urn%3A...") are noise in a summary
    .replace(/\b(https?:\/\/|www\.)\S+/gi, " ")
    .replace(/\S*[=%&]\S*[=%&]\S*/g, " ");
  const sentences = normalizeWhitespace(cleaned).match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [];
  const out: string[] = [];
  for (const raw of sentences) {
    const s = raw.trim();
    if (s.length < 25 || SKIP_SENTENCE.test(s)) continue;
    out.push(s);
    if (out.join(" ").length > maxLen * 0.6 || out.length === 2) break;
  }
  const summary = out.join(" ") || normalizeWhitespace(cleaned).slice(0, maxLen);
  return summary.length > maxLen ? summary.slice(0, maxLen - 1).trimEnd() + "…" : summary;
}

export function parseFromHeader(from: string): { name: string; email: string } {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || m[2], email: m[2].trim().toLowerCase() };
  const email = from.trim().toLowerCase();
  return { name: email.split("@")[0], email };
}

export function domainOf(email: string): string {
  return (email.split("@")[1] || "").toLowerCase();
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/);
  return ((parts[0]?.[0] || "?") + (parts[1]?.[0] || "")).toUpperCase();
}
