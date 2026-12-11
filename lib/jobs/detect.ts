// Rule-based job-application email detector.
//
// Pure function, no network, no DOM: runs on the server during sync and in the
// browser for demo mode. An LLM can refine the result (see lib/jobs/refine.ts),
// but the tracker is fully functional without one.

import type { JobDetection, JobStage, RawEmail } from "../types";
import { domainOf, normalizeWhitespace } from "../text";

// ---------------------------------------------------------------------------
// Sender knowledge
// ---------------------------------------------------------------------------

const ATS_DOMAINS: [RegExp, string][] = [
  [/(^|\.)greenhouse(-mail)?\.io$/, "Greenhouse"],
  [/(^|\.)lever\.co$/, "Lever"],
  [/(^|\.)(myworkday(jobs)?|workday)\.com$/, "Workday"],
  [/(^|\.)ashbyhq\.com$/, "Ashby"],
  [/(^|\.)smartrecruiters\.com$/, "SmartRecruiters"],
  [/(^|\.)icims\.com$/, "iCIMS"],
  [/(^|\.)jobvite\.com$/, "Jobvite"],
  [/(^|\.)taleo\.net$/, "Taleo"],
  [/(^|\.)successfactors\.(com|eu)$/, "SuccessFactors"],
  [/(^|\.)bamboohr\.com$/, "BambooHR"],
  [/(^|\.)(workable|workablemail)\.com$/, "Workable"],
  [/(^|\.)recruitee\.com$/, "Recruitee"],
  [/(^|\.)teamtailor(-mail)?\.com$/, "Teamtailor"],
  [/(^|\.)breezy\.hr$/, "Breezy HR"],
  [/(^|\.)(jazzhr|applytojob)\.com$/, "JazzHR"],
  [/(^|\.)personio\.(de|com)$/, "Personio"],
  [/(^|\.)rippling(mail)?\.com$/, "Rippling"],
  [/(^|\.)gem\.com$/, "Gem"],
  [/(^|\.)hackerrank(forwork)?\.com$/, "HackerRank"],
  [/(^|\.)codility\.com$/, "Codility"],
  [/(^|\.)hackerearth\.com$/, "HackerEarth"],
  [/(^|\.)codesignal\.com$/, "CodeSignal"],
  [/(^|\.)(mettl|mercer)\.com$/, "Mercer Mettl"],
  [/(^|\.)testgorilla\.com$/, "TestGorilla"],
  [/(^|\.)hirevue\.com$/, "HireVue"],
  [/(^|\.)karat\.(io|com)$/, "Karat"],
  [/(^|\.)calendly\.com$/, "Calendly"],
  [/(^|\.)goodtime\.io$/, "GoodTime"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)(wellfound|angel)\.co(m)?$/, "Wellfound"],
  [/(^|\.)(indeed|indeedemail)\.com$/, "Indeed"],
  [/(^|\.)naukri\.com$/, "Naukri"],
  [/(^|\.)instahyre\.com$/, "Instahyre"],
  [/(^|\.)unstop\.com$/, "Unstop"],
  [/(^|\.)internshala\.com$/, "Internshala"],
  [/(^|\.)glassdoor\.com$/, "Glassdoor"],
  [/(^|\.)(foundit|monster|monsterindia)\.(in|com)$/, "foundit"],
  [/(^|\.)ambitionbox\.com$/, "AmbitionBox"],
];

/**
 * Job boards and practice platforms send far more marketing than application updates,
 * so their emails must talk about *your* application to count (see BOARD_APPLICATION).
 */
export const JOB_BOARDS = new Set([
  "LinkedIn", "Wellfound", "Indeed", "Naukri", "Instahyre", "Unstop", "Internshala", "Glassdoor", "foundit", "AmbitionBox",
]);
/** Senders whose marketing (contests, courses) looks like hiring mail. Real ATSs are exempt from the content check. */
const MARKETING_PRONE = new Set([...JOB_BOARDS, "HackerRank", "HackerEarth", "CodeSignal"]);

const PERSONAL_DOMAINS =
  /^(gmail|googlemail|outlook|hotmail|live|yahoo|ymail|icloud|me|aol|proton|protonmail|zoho|mail|gmx|yandex|rediffmail)\.[a-z.]+$/;

export function atsFor(fromEmail: string): string | null {
  const d = domainOf(fromEmail);
  for (const [re, name] of ATS_DOMAINS) if (re.test(d)) return name;
  return null;
}

// ---------------------------------------------------------------------------
// Stage patterns (ordered by precedence when several match)
// ---------------------------------------------------------------------------

const STAGE_PATTERNS: Record<JobStage, RegExp[]> = {
  offer: [
    /\boffer letter\b/,
    /\b(pleased|delighted|happy|excited|thrilled) to (formally )?(offer|extend)/,
    /\bextend(ing)? (you )?(an|the|our) offer\b/,
    /\boffer of employment\b/,
    /\b(job|internship|employment) offer\b/,
    /\bcongratulations[^.]{0,60}\boffer\b/,
    /\baccept(ing)? (the|our|this) offer\b/,
  ],
  rejected: [
    /\bregret to (inform|let you know)\b/,
    /\b(not|won't|will not|unable to|cannot) (be )?(moving|move|proceed|proceeding|progress|progressing|going) (forward |further )?(with|on) your (application|candidacy|profile)\b/,
    /\bdecided (not )?to (move|proceed|go) forward with (other|another|a different) (candidate|applicant)/,
    /\b(decided|chosen) to pursue other (candidates|applicants)\b/,
    /\bnot (been )?selected (for|to)\b/,
    /\b(we('ve| have)?|have) decided not to (move|proceed|progress|continue)\b/,
    /\bposition has (now )?been filled\b/,
    /\bother candidates (whose|who)\b/,
    /\bnot (be )?(a|the right) (fit|match) (for|at this time)\b/,
    /\bunable to offer you\b/,
    /\bunfortunately,? (we|after|at this (time|stage)|this time|your application)\b/,
    /\bno longer (being )?consider(ed|ing) (for|your)\b/,
  ],
  interview: [
    /\b(invite|invitation|inviting) (you )?(to|for) (an? |the |your )?([\w-]+ ){0,2}(interview|conversation|call|chat|discussion|round)\b/,
    /\binterview (invitation|invite|request|scheduled|confirmation|confirmed|details|reminder|availability|schedule|slot|with)\b/,
    /\bschedul(e|ing) (an? |your |the )?([\w-]+ ){0,2}(interview|call|chat|conversation|screen)\b/,
    /\b(phone|video|technical|virtual|onsite|on-site|final|hr|recruiter|hiring manager) (screen|interview|round)\b/,
    /\bnext round\b/,
    /\b(calendly|goodtime)\.(com|io)\//,
    /\b(share|send|provide|let (us|me) know) your availability\b/,
    /\bmove (you )?forward (to|with) (the next|an?) (stage|step|round|interview)\b/,
  ],
  assessment: [
    /\b(online|coding|technical|aptitude|skills?|cognitive|psychometric|programming) (assessment|test|challenge|exercise|evaluation)\b/,
    /\btake[- ]home (assignment|challenge|test|exercise|project|task)\b/,
    /\b(hackerrank|codility|hackerearth|codesignal|mettl|testgorilla|coderbyte|imocha|hirevue)\b/,
    /\bcomplete (the|this|your|an|a|our) ([\w-]+ ){0,2}(assessment|test|challenge|assignment|exercise)\b/,
    /\bassessment (link|invitation|invite|instructions)\b/,
  ],
  applied: [
    /\bthank(s| you) for (applying|your application|submitting your application)\b/,
    /\b(we('ve| have)|has been|was) (successfully )?(received|submitted) (your )?application\b/,
    /\bapplication (has been )?(received|submitted|confirmation|complete)\b/,
    /\byour application (was|has been) (sent|submitted|received|viewed)\b/,
    /\bthank(s| you) for (your )?interest in (joining|working|the|our|a career|a role|a position)\b/,
    /\bsuccessfully applied\b/,
    /\bwe('ll| will) (carefully )?review your (application|resume|cv|profile|qualifications)\b/,
  ],
};

// When multiple stages match, the later-in-pipeline / more decisive one wins.
const PRECEDENCE: JobStage[] = ["offer", "rejected", "interview", "assessment", "applied"];

const JOB_CONTEXT =
  /\b(application|applying|applied|candidate|candidacy|position|role|interview|recruit\w*|hiring|talent acquisition|resume|cv|job|intern|internship|opening|assessment|offer|exercise)\b/g;

const NOT_JOB_CONTEXT =
  /\b(loan|credit card|mortgage|insurance|visa application|passport|admission|scholarship|tenancy|rental application|app store|google play)\b/;

/** Learning, community and marketing content that uses hiring words ("interview prep", "coding challenge"). */
const CONTENT_SUBJECT =
  /\b(digest|newsletter|contests?|quiz|webinar|workshop|masterclass|bootcamp|hackathon|enrol(l)?(ment)?|trending)\b/i;
const CONTENT_BODY =
  /\b(enrol(l)? now|register now|win (amazing |exciting |cool )?prizes|trending posts|weekly contest|trainee program(me)?|training program(me)?|typically paid|join (our|the) (course|program|bootcamp))\b/i;

/** What a job-board email must say to be about an application the user made. */
const BOARD_APPLICATION =
  /\b(your application (was|has been|is) (sent|submitted|received|viewed|shortlisted|under review)|you (have )?applied (for|to)|application (submitted|received|viewed|status)|(has|have) (viewed|shortlisted) your (application|profile|resume)|shortlisted|interview (with|invitation|invite|scheduled|slot)|invited you to (an? )?(interview|assessment|test)|regret to inform|not (be )?moving forward|unfortunately)\b/i;

const JOB_ALERT =
  /\b(job alert|jobs? for you|jobs? matching|recommended jobs?|new jobs|jobs? (that )?match|similar jobs|is hiring|are hiring|top job picks|jobs in your area|job recommendations|matches your (profile|preferences)|explore (more )?jobs|people also (viewed|applied)|apply now)\b/;

// ---------------------------------------------------------------------------
// Company / role / deadline extraction
// ---------------------------------------------------------------------------

const COMPANY_STOP = new Set(
  [
    "we", "our", "the", "this", "your", "you", "thank", "thanks", "hi", "hello", "dear", "unfortunately",
    "team", "recruiting", "careers", "talent", "hiring", "jobs", "hr", "no-reply", "noreply", "notifications",
    "greenhouse", "lever", "workday", "linkedin", "indeed", "ashby", "smartrecruiters", "icims", "jobvite",
    "hackerrank", "codility", "hackerearth", "codesignal", "calendly", "us", "them", "it", "applying", "application",
  ].map((s) => s.toLowerCase())
);

const COMPANY_TEAM_WORDS =
  /\s*[-|–,]?\s*\b(recruiting|recruitment|careers?|talent( acquisition)?|hiring( team)?|jobs|people( team| ops)?|hr|human resources|university( recruiting)?|campus( recruiting)?|team|notifications?|no-?reply)\b.*$/i;

const LEGAL_SUFFIX = /[,\s]+(inc\.?|llc|ltd\.?|limited|pvt\.?|private limited|gmbh|corp\.?|corporation|co\.)$/i;

function cleanCompany(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let c = normalizeWhitespace(raw)
    .replace(/^(the|team)\s+/i, "")
    .replace(/[.!,:;'"’)]+$/, "")
    .replace(LEGAL_SUFFIX, "")
    .trim();
  c = c.replace(/\s+(team|careers|recruiting)$/i, "").trim();
  if (c.length < 2 || c.length > 40) return null;
  if (c.split(/\s+/).length > 4) return null;
  if (COMPANY_STOP.has(c.toLowerCase())) return null;
  if (!/^[\p{Lu}\d]/u.test(c)) return null;
  return c;
}

// A capitalised name of 1–4 words on a single line ("Northwind Labs", "Kestrel AI", "Node.js Foundation").
const WORD = String.raw`[\p{Lu}\d][\p{L}\d&'’\-]*(?:\.[\p{L}\d]+)*`;
const CAP = String.raw`(${WORD}(?:[ \t]+(?:&[ \t]+)?${WORD}){0,3})`;

// Patterns applied to subject + body.
const COMPANY_PATTERNS: RegExp[] = [
  new RegExp(String.raw`your application (?:was sent to|was viewed by|has been sent to|to|with)[ \t]+${CAP}`, "u"),
  new RegExp(String.raw`(?:thank(?:s| you) for (?:your )?interest in (?:joining |working (?:at|with) )?|thank(?:s| you) for applying (?:to|at|with)[ \t]+)${CAP}`, "u"),
  new RegExp(String.raw`(?:applying|applied|application) (?:to|at|with)[ \t]+${CAP}`, "u"),
  new RegExp(String.raw`(?:position|role|internship|opening|opportunity|interview|offer|assessment|journey|career)s? (?:at|with|from)[ \t]+${CAP}`, "u"),
  new RegExp(String.raw`(?:the|from the)[ \t]+${CAP}[ \t]+(?:recruiting|recruitment|talent|hiring|careers|people|HR|university)\b`, "u"),
  new RegExp(String.raw`\bjoin(?:ing)?[ \t]+${CAP}[ \t]+as\b`, "u"),
  new RegExp(String.raw`^${CAP}[ \t]+(?:has invited you|invites you|would like to invite you)`, "mu"),
  // Signature lines: "Technical Recruiter, Northwind Labs" / "Talent Partner, Tidewater Systems"
  new RegExp(String.raw`^[\p{L} ]*\b(?:recruit\w*|talent[\p{L} ]*|hiring[\p{L} ]*|lead|manager|partner|hr)[ \t]*,[ \t]*${CAP}[ \t]*$`, "imu"),
];

// "Kestrel AI: let's schedule…", "Orbitpay | Application confirmation", "Interview invitation – Northwind Labs"
const SUBJECT_PREFIX = new RegExp(String.raw`^${CAP}[ \t]*(?:[|:]|[–—][ \t])`, "u");
const SUBJECT_SUFFIX = new RegExp(String.raw`(?:interview|application|offer|assessment|invitation|update)[\p{L} ]*[ \t][|–—-][ \t]+${CAP}[ \t]*$`, "iu");
const SUBJECT_PREFIX_STOP = /^(re|fwd?|next|update|invitation|reminder|action|important|congratulations|application|interview|your|thank|thanks|new|urgent)\b/i;

function companyFromDisplayName(name: string, ats: string | null): string | null {
  const n = normalizeWhitespace(name.replace(/["']/g, ""));
  if (!n || /no-?reply|notification/i.test(n) && !COMPANY_TEAM_WORDS.test(n)) return null;
  // "Jane from Stripe", "Jane at Stripe", "Jane | Stripe"
  const via = n.match(/\b(?:from|at|@)\s+(.+)$/i) || n.match(/\|\s*(.+)$/);
  if (via) return cleanCompany(via[1].replace(/\s+via\s+.*$/i, ""));
  if (COMPANY_TEAM_WORDS.test(n)) return cleanCompany(n.replace(COMPANY_TEAM_WORDS, ""));
  // ATS mail usually uses the hiring company as display name ("Stripe <no-reply@hire.lever.co>")
  if (ats && !new RegExp(`^${ats}$`, "i").test(n)) {
    const words = n.split(/\s+/);
    // Two capitalised words is most likely a person ("Jane Doe"), not a company.
    if (words.length === 2 && words.every((w) => /^\p{Lu}\p{Ll}+$/u.test(w))) return null;
    return cleanCompany(n.replace(/\s+via\s+.*$/i, ""));
  }
  return null;
}

function companyFromDomain(email: string): string | null {
  const d = domainOf(email);
  if (!d || PERSONAL_DOMAINS.test(d) || atsFor(email)) return null;
  const labels = d.split(".");
  // handle co.uk / co.in / com.au style TLDs
  const sld = labels.length >= 3 && /^(co|com|org|net|ac|gov)$/.test(labels[labels.length - 2])
    ? labels[labels.length - 3]
    : labels[labels.length - 2];
  if (!sld || sld.length < 2) return null;
  return sld.charAt(0).toUpperCase() + sld.slice(1);
}

const ROLE_NOUN =
  /\b(engineer|engineering|developer|intern|internship|analyst|designer|manager|scientist|associate|consultant|specialist|lead|architect|sde|swe|researcher|programmer|administrator|coordinator|representative|executive|officer|trainee|apprentice|fellow|technician|writer|marketer|recruiter|accountant|operations|product|data|marketing|sales|support|devops|sre|qa|tester|graduate|strategist|advocate)\b/i;

const ROLE_PATTERNS: RegExp[] = [
  /(?:for|of) (?:the |our |a |an )?(?:position|role) of\s+([^.,\n!(]{3,70})/i,
  /(?:for|to|in) (?:the |our |a |an |your )?([A-Z][\w/&+#' -]{2,70}?)\s+(?:position|role|opening|vacancy|requisition)\b/,
  /application (?:for|to) (?:the )?([A-Z][^\n.,!:(]{2,70}?)(?:\s+(?:position|role))?(?:\s+(?:at|with)\s|\s+[-–]\s|[.,!:(\n]|$)/,
  /applying for (?:the )?([A-Z][^\n.,!]{2,70}?)\s+(?:at|with|position|role)\b/,
  /^Application received:\s*([^\n]{3,70})$/m,
  // LinkedIn / job-board layout: "Backend Developer\nParcelwise · Bengaluru, India"
  /^([A-Z][^\n·|]{2,60})\n[^\n]{2,60} · /m,
  /interview for (?:the )?([A-Z][^\n.,!]{2,70}?)(?:\s+(?:position|role))?\s+(?:at|with)\b/,
  /\bas (?:an? |our )?(?:new )?([A-Z][\w/&+# -]{2,60}?)(?:\s+(?:at|with|on)\s|[.,!\n])/,
];

function cleanRole(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const r = normalizeWhitespace(raw)
    .replace(/^.*\bfor (the |a |an )?(?=[A-Z])/, "") // "Kestrel AI for the ML Engineer" → "ML Engineer"
    .replace(/^(the|our|a|an)\s+/i, "")
    .replace(/\s+(position|role|opening|vacancy)\b.*$/i, "")
    .replace(/\s*\(.*$/, "")
    .replace(/\s+(at|with|in)\s+.*$/i, "")
    .replace(/\s*\((?:job|req|id)[^)]*\)\s*$/i, "")
    .replace(/[\s,.;:–-]+$/, "")
    .trim();
  if (r.length < 3 || r.length > 70) return null;
  if (/\b(your|our|we|us|application|interest|thank|team)\b/i.test(r)) return null;
  if (!ROLE_NOUN.test(r)) return null;
  return r;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function extractDeadline(text: string, emailDate: Date): string | null {
  const rel = text.match(/\bwithin (?:the next )?(\d{1,3})\s*(hours?|hrs?|days?|business days?)\b/i);
  if (rel) {
    const n = Number(rel[1]);
    const ms = /^h/i.test(rel[2]) ? n * 3600e3 : n * 86400e3;
    if (n > 0 && ms <= 60 * 86400e3) return new Date(emailDate.getTime() + ms).toISOString();
  }
  const abs = text.match(
    /\b(?:by|before|until|deadline(?: is)?[:\s]|due(?: date)?(?: is)?[:\s]|expires?(?: on)?|no later than)\s*(?:[a-z]+day,?\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\.?|([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?)(?:,?\s+(\d{4}))?/i
  );
  if (abs) {
    // groups: 1 day, 2 month ("14 December") | 3 month, 4 day ("December 14") | 5 year
    const day = Number(abs[1] || abs[4]);
    const mon = MONTHS.indexOf((abs[2] || abs[3] || "").slice(0, 3).toLowerCase());
    if (mon >= 0 && day >= 1 && day <= 31) {
      const year = abs[5] ? Number(abs[5]) : emailDate.getUTCFullYear();
      // Date-only deadline: store midday UTC so it shows as the same calendar day in every timezone.
      let d = new Date(Date.UTC(year, mon, day, 12, 0));
      if (!abs[5] && d.getTime() < emailDate.getTime() - 86400e3) d = new Date(Date.UTC(year + 1, mon, day, 12, 0));
      const delta = d.getTime() - emailDate.getTime();
      if (delta > -86400e3 && delta < 120 * 86400e3) return d.toISOString();
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function detectJob(email: RawEmail): JobDetection {
  const none = (reasons: string[]): JobDetection => ({
    isJob: false, stage: null, confidence: 0, company: null, role: null, deadline: null, ats: null, reasons, source: "rules",
  });

  if (email.labelIds.includes("SENT") || email.labelIds.includes("DRAFT")) return none(["Sent by you"]);

  const subject = normalizeWhitespace(email.subject);
  const body = email.bodyText.slice(0, 6000);
  const original = `${subject}\n${body}`;
  const text = original.toLowerCase();
  const ats = atsFor(email.fromEmail);
  const reasons: string[] = [];

  const contextHits = new Set((text.slice(0, 2500).match(JOB_CONTEXT) || []).map((s) => s.toLowerCase()));
  if (!ats && contextHits.size === 0) return none(["No hiring-related language"]);
  if ((!ats || MARKETING_PRONE.has(ats)) && (CONTENT_SUBJECT.test(subject) || CONTENT_BODY.test(body.slice(0, 1500)))) {
    return none(["Course, contest or newsletter content, not an application"]);
  }
  if (ats && JOB_BOARDS.has(ats) && !BOARD_APPLICATION.test(text.slice(0, 3000))) {
    return none([`${ats} marketing, not about an application you made`]);
  }
  if (!ats && NOT_JOB_CONTEXT.test(text.slice(0, 1500))) return none(["Looks like a non-job application"]);

  const matched: Partial<Record<JobStage, string>> = {};
  for (const stage of PRECEDENCE) {
    for (const re of STAGE_PATTERNS[stage]) {
      const m = text.match(re);
      if (m) {
        matched[stage] = m[0];
        break;
      }
    }
  }

  // "Interview" in the subject is a strong signal even without a pattern hit in the body.
  if (!matched.interview && /\binterview\b/i.test(subject) && !/\btips\b|\bguide\b|\bprep(are|aration)?\b/i.test(subject)) {
    matched.interview = "“interview” in subject";
  }
  if (!matched.interview && email.hasCalendarInvite && contextHits.size >= 2) {
    matched.interview = "calendar invite";
  }

  const isAlert = JOB_ALERT.test(subject.toLowerCase());
  const stage = PRECEDENCE.find((s) => matched[s]) || null;

  if (!stage) return none(["Hiring-related, but no application stage found"]);
  // A single job word is enough only when a specific stage phrase also matched.
  const strongMatch = !matched[stage]!.startsWith("“") && matched[stage] !== "calendar invite";
  if (!ats && contextHits.size < 2 && !strongMatch) return none(["Too little hiring-related language"]);
  if (email.listUnsubscribe && !ats) return none(["Newsletter / bulk mail"]);
  if (isAlert && stage === "applied" && !/your application (was|has been)/.test(text)) {
    return none(["Job alert / recommendation, not an application"]);
  }
  if (isAlert && !ats) return none(["Job alert / recommendation, not an application"]);
  if (email.labelIds.includes("CATEGORY_PROMOTIONS") && !ats && stage === "applied") {
    return none(["Promotional email"]);
  }

  reasons.push(`Matched “${matched[stage]!.trim()}” → ${stage}`);
  if (ats) reasons.push(`Sent via ${ats}`);

  // Company
  let company: string | null = null;
  const tryCompany = (m: RegExpMatchArray | null, where: string) => {
    const c = cleanCompany(m?.[1]);
    if (!company && c && c.toLowerCase() !== ats?.toLowerCase()) {
      company = c;
      reasons.push(`Company from ${where}: “${m![0].trim().slice(0, 60)}”`);
    }
  };
  for (const re of COMPANY_PATTERNS) tryCompany(original.match(re), "text");
  const prefix = subject.replace(/^((re|fwd?|aw|tr)\s*:\s*)+/i, "").match(SUBJECT_PREFIX);
  if (prefix && !SUBJECT_PREFIX_STOP.test(prefix[1])) tryCompany(prefix, "subject");
  tryCompany(subject.match(SUBJECT_SUFFIX), "subject");
  if (!company) {
    company = companyFromDisplayName(email.fromName, ats);
    if (company) reasons.push(`Company from sender name “${email.fromName}”`);
  }
  if (!company) {
    company = companyFromDomain(email.fromEmail);
    if (company) reasons.push(`Company from sender domain ${domainOf(email.fromEmail)}`);
  }

  // Role
  let role: string | null = null;
  for (const re of ROLE_PATTERNS) {
    const r = cleanRole(original.match(re)?.[1]);
    if (r) {
      role = r;
      break;
    }
  }

  const emailDate = new Date(email.date);
  const deadline = stage === "assessment" || stage === "interview" || stage === "offer"
    ? extractDeadline(body, emailDate)
    : null;

  let confidence = 0.7;
  if (ats) confidence += 0.15;
  if (company) confidence += 0.05;
  if (Object.keys(matched).length > 2) confidence -= 0.1; // conflicting signals
  if (matched[stage]?.startsWith("“interview”")) confidence -= 0.15;
  confidence = Math.max(0.3, Math.min(0.97, confidence));

  return { isJob: true, stage, confidence, company, role, deadline, ats, reasons, source: "rules" };
}

/** Normalised key used to group emails from the same company into one application. */
export function companyKey(company: string): string {
  return company
    .toLowerCase()
    .replace(LEGAL_SUFFIX, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Gmail search query that narrows the mailbox to likely job emails before rules run. */
export function jobSearchQuery(days: number): string {
  const senders = [
    "greenhouse.io", "greenhouse-mail.io", "lever.co", "myworkday.com", "myworkdayjobs.com", "ashbyhq.com",
    "smartrecruiters.com", "icims.com", "jobvite.com", "taleo.net", "workablemail.com", "recruitee.com",
    "teamtailor.com", "bamboohr.com", "hackerrank.com", "hackerrankforwork.com", "codility.com", "hackerearth.com",
    "codesignal.com", "mettl.com", "testgorilla.com", "hirevue.com", "jobs-noreply@linkedin.com", "wellfound.com",
  ].map((s) => `from:${s}`);
  const phrases = [
    '"thank you for applying"', '"thanks for applying"', '"your application"', '"application received"',
    '"interview"', '"assessment"', '"offer letter"', '"regret to inform"', '"moving forward"',
    '"next steps"', '"your candidacy"', '"coding challenge"', '"take-home"',
  ];
  return `newer_than:${days}d -in:sent -in:drafts -in:chats {${[...senders, ...phrases].join(" ")}}`;
}
