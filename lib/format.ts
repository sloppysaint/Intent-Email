// Date/label formatting shared by the UI.

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;

export function timeAgo(iso: string, now = Date.now()): string {
  const d = now - new Date(iso).getTime();
  if (d < MIN) return "just now";
  if (d < HOUR) return `${Math.floor(d / MIN)}m ago`;
  if (d < DAY) return `${Math.floor(d / HOUR)}h ago`;
  if (d < 30 * DAY) return `${Math.floor(d / DAY)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Inbox-style date: time today, weekday this week, otherwise "Dec 3". */
export function listDate(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  if (now - date.getTime() < 6 * DAY) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function fullDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export function dueLabel(iso: string, now = Date.now()): { text: string; tone: "overdue" | "soon" | "later" } {
  const d = new Date(iso).getTime() - now;
  if (d < 0) return { text: "Overdue", tone: "overdue" };
  if (d < DAY) return { text: d < HOUR * 2 ? "Due now" : `Due in ${Math.round(d / HOUR)}h`, tone: "soon" };
  const days = Math.round(d / DAY);
  return { text: `Due in ${days}d`, tone: days <= 3 ? "soon" : "later" };
}

export function gmailLink(accountEmail: string, messageId: string): string {
  return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(accountEmail)}#all/${messageId}`;
}

export function gmailCompose(accountEmail: string, to: string, subject: string, body: string): string {
  const p = new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body, authuser: accountEmail });
  return `https://mail.google.com/mail/?${p}`;
}
