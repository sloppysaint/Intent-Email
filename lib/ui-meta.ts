import type { Intent, JobStage } from "./types";

// Muted tinted chips that read in both themes. Each tone = background + text + dot.
export const TONES = {
  green: "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300",
  blue: "bg-sky-50 text-sky-800 dark:bg-sky-400/10 dark:text-sky-300",
  violet: "bg-violet-50 text-violet-800 dark:bg-violet-400/10 dark:text-violet-300",
  amber: "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300",
  red: "bg-rose-50 text-rose-800 dark:bg-rose-400/10 dark:text-rose-300",
  orange: "bg-orange-50 text-orange-800 dark:bg-orange-400/10 dark:text-orange-300",
  pink: "bg-pink-50 text-pink-800 dark:bg-pink-400/10 dark:text-pink-300",
  teal: "bg-teal-50 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300",
  gray: "bg-stone-100 text-stone-700 dark:bg-white/5 dark:text-stone-300",
} as const;

export const DOTS: Record<keyof typeof TONES, string> = {
  green: "bg-emerald-500", blue: "bg-sky-500", violet: "bg-violet-500", amber: "bg-amber-500", red: "bg-rose-500",
  orange: "bg-orange-500", pink: "bg-pink-500", teal: "bg-teal-500", gray: "bg-stone-400",
};

export const STAGE_META: Record<JobStage, { label: string; tone: keyof typeof TONES; hint: string }> = {
  applied: { label: "Applied", tone: "blue", hint: "Application confirmed, waiting to hear back" },
  assessment: { label: "Assessment", tone: "amber", hint: "Online test or take-home" },
  interview: { label: "Interview", tone: "violet", hint: "Screens and interview rounds" },
  offer: { label: "Offer", tone: "green", hint: "Offer received" },
  rejected: { label: "Rejected", tone: "gray", hint: "Closed by the company" },
};

export const INTENT_META: Record<Intent, { label: string; tone: keyof typeof TONES }> = {
  job: { label: "Job", tone: "green" },
  urgent: { label: "Urgent", tone: "red" },
  meeting: { label: "Meeting", tone: "blue" },
  request: { label: "Request", tone: "amber" },
  personal: { label: "Personal", tone: "teal" },
  primary: { label: "Important", tone: "violet" },
  update: { label: "Update", tone: "gray" },
  info: { label: "Newsletter", tone: "gray" },
  social: { label: "Social", tone: "pink" },
  promotion: { label: "Promotion", tone: "orange" },
  other: { label: "Other", tone: "gray" },
};
