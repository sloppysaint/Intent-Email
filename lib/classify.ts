// Rule-based inbox intent classification. Works with zero API keys.

import type { IntentResult, JobDetection, RawEmail } from "./types";
import { domainOf } from "./text";

const PERSONAL_DOMAIN = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail)\./;

export function classifyIntent(email: RawEmail, job: JobDetection | null): IntentResult {
  const r = (intent: IntentResult["intent"], ...reasons: string[]): IntentResult => ({ intent, reasons, source: "rules" });
  const subject = email.subject.toLowerCase();
  const head = `${subject}\n${email.bodyText.slice(0, 2000).toLowerCase()}`;
  const labels = new Set(email.labelIds);

  if (job?.isJob) return r("job", ...job.reasons);

  if (/\b(urgent|asap|immediately|action required|final (notice|reminder)|last chance to respond|account (suspended|locked)|security alert|payment (failed|declined)|overdue)\b/.test(subject)) {
    return r("urgent", "Urgent wording in subject");
  }
  if (email.hasCalendarInvite || /^(invitation|updated invitation|accepted|declined):/i.test(email.subject)) {
    return r("meeting", "Calendar invitation");
  }
  if (/\b(meeting|call|sync|catch[- ]up|1:1|standup)\b.{0,40}\b(at|on|tomorrow|today|monday|tuesday|wednesday|thursday|friday)\b|\bzoom\.us\/j\/|meet\.google\.com\//.test(head)) {
    return r("meeting", "Mentions a meeting time or link");
  }
  if (labels.has("CATEGORY_PROMOTIONS")) return r("promotion", "Gmail category: Promotions");
  if (labels.has("CATEGORY_SOCIAL")) return r("social", "Gmail category: Social");
  if (labels.has("CATEGORY_FORUMS")) return r("info", "Gmail category: Forums");

  const isBulk = !!email.listUnsubscribe;
  if (isBulk && /\b(% off|sale|discount|deal|coupon|free shipping|limited time|shop now|offer ends)\b/.test(head)) {
    return r("promotion", "Bulk email with sales language");
  }
  if (labels.has("CATEGORY_UPDATES")) {
    return r("update", "Gmail category: Updates");
  }
  if (isBulk) return r("info", "Mailing list / newsletter (has unsubscribe link)");

  if (/\b(could you|can you|would you|please (send|review|confirm|share|let me know|approve|sign)|let me know (if|whether|when)|waiting for your)\b/.test(head)) {
    return r("request", "Asks you to do something");
  }
  if (/\b(deadline|due (today|tomorrow)|by (eod|end of day|tonight))\b/.test(head)) {
    return r("urgent", "Mentions a near deadline");
  }
  if (PERSONAL_DOMAIN.test(domainOf(email.fromEmail))) {
    return r("personal", "Sent from a personal address");
  }
  if (labels.has("IMPORTANT")) return r("primary", "Marked important by Gmail");
  return r("other", "No strong signal");
}
