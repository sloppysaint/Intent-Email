// Demo inbox: fictional companies and people. Used by /demo (no login needed)
// and by the detector tests. Dates are relative to "now" so the demo never goes stale.

import type { RawEmail } from "../types";
import { parseFromHeader } from "../text";

interface Fixture {
  from: string;
  subject: string;
  daysAgo: number;
  body: string;
  labels?: string[];
  thread?: string;
  unsubscribe?: boolean;
  invite?: boolean;
  /** not in the inbox (older history) */
  archived?: boolean;
  /** expected detector output, used by tests */
  expect?: { stage: string | null; company?: string; role?: string };
}

const F: Fixture[] = [
  // ── Northwind Labs: applied → assessment → interview → offer ─────────────
  {
    from: "Northwind Labs <no-reply@us.greenhouse-mail.io>",
    subject: "Thank you for applying to Northwind Labs",
    daysAgo: 34,
    thread: "nw",
    body: `Hi Alex,

Thank you for applying for the Software Engineer Intern position at Northwind Labs. We have received your application and our team will carefully review your qualifications.

If your background is a match, a member of our recruiting team will reach out about next steps.

Best,
The Northwind Labs Recruiting Team`,
    expect: { stage: "applied", company: "Northwind Labs", role: "Software Engineer Intern" },
  },
  {
    from: "Northwind Labs Recruiting <recruiting@northwindlabs.example>",
    subject: "Next step: Online assessment for Software Engineer Intern",
    daysAgo: 27,
    thread: "nw-oa",
    body: `Hi Alex,

Congratulations on moving to the next stage! As a next step, we'd like you to complete a HackerRank coding assessment. The test takes about 90 minutes.

Please complete the assessment within 7 days using the link below:
https://www.hackerrank.com/test/abc123

Good luck!
Northwind Labs University Recruiting`,
    expect: { stage: "assessment", company: "Northwind Labs" },
  },
  {
    from: "Priya Raman <priya.raman@northwindlabs.example>",
    subject: "Interview invitation – Northwind Labs",
    daysAgo: 12,
    thread: "nw-int",
    body: `Hi Alex,

Great work on the assessment. We would like to invite you to a technical interview with two engineers from the payments team. It will be a 60 minute video call.

Please share your availability for next week, or book a slot directly: https://calendly.com/northwind/tech-interview

Thanks,
Priya Raman
Technical Recruiter, Northwind Labs`,
    expect: { stage: "interview", company: "Northwind Labs" },
  },
  {
    from: "Priya Raman <priya.raman@northwindlabs.example>",
    subject: "Your offer from Northwind Labs 🎉",
    daysAgo: 2,
    thread: "nw-int",
    labels: ["UNREAD", "IMPORTANT", "STARRED"],
    body: `Hi Alex,

Congratulations! We are delighted to offer you the Software Engineer Intern role at Northwind Labs for Summer 2027. Your offer letter is attached, including compensation and start date details.

Please review and let us know your decision by December 18. Happy to set up a call to answer any questions.

Warmly,
Priya`,
    expect: { stage: "offer", company: "Northwind Labs" },
  },

  // ── Lumenary: applied → rejected ────────────────────────────────────────
  {
    from: "Lumenary <no-reply@hire.lever.co>",
    subject: "Your application to Lumenary",
    daysAgo: 40,
    thread: "lm",
    body: `Hi Alex,

Thanks for applying to Lumenary! We've received your application for the Frontend Engineer role and will review it shortly.

– Lumenary Talent Team`,
    expect: { stage: "applied", company: "Lumenary", role: "Frontend Engineer" },
  },
  {
    from: "Lumenary <no-reply@hire.lever.co>",
    subject: "Update on your application to Lumenary",
    daysAgo: 18,
    thread: "lm",
    body: `Hi Alex,

Thank you for your interest in Lumenary and for the time you invested in applying for the Frontend Engineer role.

After careful consideration, we have decided to move forward with other candidates whose experience more closely matches our current needs. We'll keep your profile on file for future openings.

Best of luck with your search,
Lumenary Talent Team`,
    expect: { stage: "rejected", company: "Lumenary" },
  },

  // ── Parcelwise: applied via LinkedIn, no reply (follow-up) ─────────────
  {
    from: "LinkedIn <jobs-noreply@linkedin.com>",
    subject: "Alex, your application was sent to Parcelwise",
    daysAgo: 25,
    thread: "pw",
    labels: ["CATEGORY_UPDATES"],
    body: `Your application was sent to Parcelwise

Backend Developer
Parcelwise · Bengaluru, India (Hybrid)

Applied on LinkedIn. You can track your application in My Jobs.`,
    expect: { stage: "applied", company: "Parcelwise", role: "Backend Developer" },
  },

  // ── Brightloop: applied → take-home with deadline ─────────────────────
  {
    from: "Brightloop Careers <brightloop@myworkday.com>",
    subject: "Application received: Data Analyst",
    daysAgo: 9,
    thread: "bl",
    body: `Dear Alex,

Thank you for your interest in Brightloop. Your application for the Data Analyst position (Req ID R-2231) has been received. We will review your qualifications and contact you if there is a fit.

Brightloop Talent Acquisition`,
    expect: { stage: "applied", company: "Brightloop", role: "Data Analyst" },
  },
  {
    from: "Marco Ellis <marco@brightloop.example>",
    subject: "Brightloop – take-home exercise",
    daysAgo: 2,
    thread: "bl-th",
    labels: ["UNREAD", "IMPORTANT"],
    body: `Hi Alex,

Thanks for chatting earlier. As discussed, the next stage is a short take-home exercise: analyse the attached sales dataset and send us a 1-page write-up of your findings.

Please submit it within 5 days. Shout if anything is unclear.

Marco
Analytics Lead, Brightloop`,
    expect: { stage: "assessment", company: "Brightloop" },
  },

  // ── Kestrel AI: applied → interview scheduling → confirmed ──────────────
  {
    from: "Kestrel AI <no-reply@ashbyhq.com>",
    subject: "Thanks for applying to Kestrel AI",
    daysAgo: 20,
    thread: "ks",
    body: `Hi Alex,

Thanks for applying to Kestrel AI for the Machine Learning Engineer Intern role. Our team reviews every application and we'll be in touch soon.

Kestrel AI Hiring Team`,
    expect: { stage: "applied", company: "Kestrel AI", role: "Machine Learning Engineer Intern" },
  },
  {
    from: "Sam Okafor <sam@kestrel.example>",
    subject: "Kestrel AI: let's schedule your interview",
    daysAgo: 6,
    thread: "ks-int",
    body: `Hi Alex,

We enjoyed reviewing your profile and would love to schedule a 45-minute interview with our ML team lead. Please let us know your availability for the coming week.

Sam Okafor
Recruiting, Kestrel AI`,
    expect: { stage: "interview", company: "Kestrel AI" },
  },
  {
    from: "Sam Okafor <sam@kestrel.example>",
    subject: "Re: Kestrel AI: let's schedule your interview",
    daysAgo: 1,
    thread: "ks-int",
    labels: ["UNREAD", "IMPORTANT"],
    body: `Hi Alex,

Confirmed – your interview is booked. You'll receive a Google Meet invite shortly. The session will cover ML fundamentals and a short system design discussion.

See you then!
Sam`,
    expect: { stage: "interview", company: "Kestrel AI" },
  },

  // ── Orbitpay: applied only (recent) ──────────────────────────────────────
  {
    from: "Orbitpay Recruiting <no-reply@greenhouse.io>",
    subject: "Orbitpay | Application confirmation",
    daysAgo: 15,
    thread: "op",
    body: `Hi Alex,

Thanks for applying to Orbitpay! Your application for Software Engineer, Payments Platform has been submitted successfully. We'll review it and get back to you.

Orbitpay Recruiting`,
    expect: { stage: "applied", company: "Orbitpay" },
  },

  // ── Fernway: applied (direct) → rejected ────────────────────────────────
  {
    from: "Fernway Careers <careers@fernway.example>",
    subject: "We received your application",
    daysAgo: 30,
    thread: "fw",
    body: `Hello Alex,

Thank you for submitting your application for the Full Stack Developer role. We have received it and our hiring team will review it over the next two weeks.

Fernway Careers`,
    expect: { stage: "applied", company: "Fernway", role: "Full Stack Developer" },
  },
  {
    from: "Fernway Careers <careers@fernway.example>",
    subject: "Your Fernway application",
    daysAgo: 3,
    thread: "fw",
    labels: ["UNREAD"],
    body: `Hello Alex,

Thank you for your patience. Unfortunately, we will not be moving forward with your application for the Full Stack Developer role at this time. The position has been filled.

We wish you all the best.
Fernway Careers`,
    expect: { stage: "rejected", company: "Fernway" },
  },

  // ── Quanta Health: applied → Codility test ──────────────────────────────
  {
    from: "Quanta Health <noreply@smartrecruiters.com>",
    subject: "Thank you for applying to Quanta Health",
    daysAgo: 11,
    thread: "qh",
    body: `Dear Alex,

Thank you for applying to Quanta Health. We have received your application for the SDE Intern position and will be in touch if your profile matches our requirements.

Quanta Health Talent Acquisition`,
    expect: { stage: "applied", company: "Quanta Health", role: "SDE Intern" },
  },
  {
    from: "Quanta Health via Codility <no-reply@codility.com>",
    subject: "Quanta Health invites you to a coding test",
    daysAgo: 8,
    thread: "qh-test",
    body: `Hello Alex,

Quanta Health has invited you to take an online coding test as part of your application for SDE Intern.

The test link expires on December 14. You will have 120 minutes once you start.

Start test: https://app.codility.com/test/xyz`,
    expect: { stage: "assessment", company: "Quanta Health" },
  },

  // ── Tidewater Systems: recruiter reaches out after an application ───────
  {
    from: "Jane Whitaker <jane.whitaker@tidewater.example>",
    subject: "Interview for DevOps Engineer at Tidewater Systems",
    daysAgo: 4,
    thread: "tw",
    labels: ["UNREAD", "IMPORTANT"],
    body: `Hi Alex,

I'm the recruiter for the DevOps Engineer role you applied to. The hiring manager would like to invite you to a phone screen this Thursday or Friday.

Could you send your availability?

Jane Whitaker
Talent Partner, Tidewater Systems`,
    expect: { stage: "interview", company: "Tidewater Systems" },
  },

  // ── Halcyon Games: applied long ago, silence ────────────────────────────
  {
    from: "Halcyon Games <noreply@workablemail.com>",
    subject: "Thanks for applying to Halcyon Games",
    daysAgo: 45,
    thread: "hg",
    body: `Hi Alex,

Thanks for applying to Halcyon Games! We've received your application for the Gameplay Programmer role. We'll be in touch if we'd like to move forward.

The Halcyon Games team`,
    expect: { stage: "applied", company: "Halcyon Games", role: "Gameplay Programmer" },
  },

  // ── Mosaic Studio: fresh application ───────────────────────────────────
  {
    from: "Mosaic Studio <no-reply@hire.lever.co>",
    subject: "Your application to Mosaic Studio",
    daysAgo: 5,
    thread: "ms",
    body: `Hi Alex,

Thanks for applying to Mosaic Studio! We've received your application for the Frontend Intern role and will review it soon.

Mosaic Studio`,
    expect: { stage: "applied", company: "Mosaic Studio", role: "Frontend Intern" },
  },

  // ── Ferrous Robotics: rejection with no earlier email ───────────────────
  {
    from: "Ferrous Robotics Recruiting <recruiting@ferrous.example>",
    subject: "Regarding your application",
    daysAgo: 7,
    thread: "fr",
    body: `Dear Alex,

Thank you for your interest in the Embedded Software Engineer position at Ferrous Robotics. We regret to inform you that we have decided not to proceed with your application.

Ferrous Robotics Recruiting`,
    expect: { stage: "rejected", company: "Ferrous Robotics", role: "Embedded Software Engineer" },
  },

  // ── Not job applications (must NOT be detected) ────────────────────────
  {
    from: "LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>",
    subject: "15 new jobs for Software Engineer in Bengaluru",
    daysAgo: 1,
    labels: ["CATEGORY_UPDATES"],
    unsubscribe: true,
    body: `Your job alert for Software Engineer in Bengaluru. 15 new jobs match your preferences. Orbitpay is hiring: Software Engineer. Apply now. Kestrel AI is hiring: ML Engineer.`,
    expect: { stage: null },
  },
  {
    from: "Indeed <alert@indeed.com>",
    subject: "Software Developer jobs matching your profile",
    daysAgo: 3,
    labels: ["CATEGORY_PROMOTIONS"],
    unsubscribe: true,
    body: `New jobs for you. Junior Developer at Acme. Apply now with your Indeed resume. Similar jobs: Backend Developer, Full Stack Developer.`,
    expect: { stage: null },
  },
  {
    from: "Dev Career Weekly <hello@devcareerweekly.example>",
    subject: "7 interview tips that got me hired",
    daysAgo: 4,
    labels: ["CATEGORY_UPDATES"],
    unsubscribe: true,
    body: `This week: how to prepare for a technical interview, what recruiters look for in a resume, and why your application might be ignored.`,
    expect: { stage: null },
  },
  {
    from: "QuickCredit <noreply@quickcredit.example>",
    subject: "Your loan application has been received",
    daysAgo: 6,
    body: `Thank you for your application. Your loan application has been received and is under review. Our team will review your application and contact you within 48 hours.`,
    expect: { stage: null },
  },
  {
    from: "Threadline Store <deals@threadline.example>",
    subject: "Your cart is waiting — 20% off ends tonight",
    daysAgo: 0,
    labels: ["CATEGORY_PROMOTIONS", "UNREAD"],
    unsubscribe: true,
    body: `You left something behind! Use code COMEBACK20 for 20% off. Limited time offer, ends tonight. Free shipping on orders over $50.`,
    expect: { stage: null },
  },
  {
    from: "This Week in TypeScript <newsletter@twits.example>",
    subject: "TypeScript 6.1, faster builds, and a new type-level trick",
    daysAgo: 2,
    unsubscribe: true,
    body: `In this issue: what's new in TypeScript 6.1, how one team cut build times in half, and a neat trick for exhaustive switch statements.`,
    expect: { stage: null },
  },
  {
    from: "Rohan Mehta <rohan.mehta@gmail.com>",
    subject: "Invitation: Capstone project sync @ Thu 5pm",
    daysAgo: 1,
    invite: true,
    labels: ["UNREAD"],
    body: `Rohan Mehta has invited you to: Capstone project sync. Thursday 5:00pm – 6:00pm. Join with Google Meet: meet.google.com/abc-defg-hij`,
    expect: { stage: null },
  },
  {
    from: "Mom <mom.family@gmail.com>",
    subject: "Sunday lunch?",
    daysAgo: 0,
    labels: ["UNREAD"],
    body: `Hi beta, are you coming home this Sunday? Can you let me know by Friday so I can plan lunch. Also please call your grandmother, she was asking about your exams.`,
    expect: { stage: null },
  },
  {
    from: "University Exams Office <exams@university.example>",
    subject: "Action required: confirm your exam registration by tomorrow",
    daysAgo: 0,
    labels: ["UNREAD", "IMPORTANT"],
    body: `Dear student, our records show your end-semester exam registration is incomplete. Please confirm your registration on the student portal by tomorrow 5pm to avoid a late fee.`,
    expect: { stage: null },
  },
  {
    from: "Shipfast <updates@shipfast.example>",
    subject: "Your order has shipped",
    daysAgo: 2,
    labels: ["CATEGORY_UPDATES"],
    body: `Good news! Your order #48213 (USB-C hub) has shipped and is expected to arrive on Friday. Track your package in the app.`,
    expect: { stage: null },
  },
  {
    from: "GitHub <noreply@github.com>",
    subject: "[sloppy/intent-email] Dependabot alert: next has a high severity vulnerability",
    daysAgo: 5,
    labels: ["CATEGORY_UPDATES"],
    body: `Dependabot found a high severity vulnerability in next. Upgrade to the patched version to resolve this alert.`,
    expect: { stage: null },
  },
  {
    from: "Hackathon Crew <team@hackcrew.example>",
    subject: "You're registered for HackCrew Winter 2026",
    daysAgo: 8,
    unsubscribe: true,
    body: `Thanks for registering for HackCrew Winter 2026! Team formation opens next week. Keep an eye on Discord for the schedule and the problem statements.`,
    expect: { stage: null },
  },
];

// ── Older history (archived) so the Insights page has a realistic 12-week sample ──
// Each story: [company, channel, role, applied N days ago, ...replies as [stage, days after applying]]
type Channel = "linkedin" | "greenhouse" | "lever" | "workday" | "referral";
type Story = [string, Channel, string, number, ...[("rejected" | "assessment" | "interview"), number][]];

const HISTORY: Story[] = [
  // LinkedIn Easy Apply: lots of volume, very few replies
  ["Arclight", "linkedin", "Software Engineer", 84],
  ["Bramble Health", "linkedin", "Backend Engineer", 80],
  ["Cinder Labs", "linkedin", "Frontend Developer", 73, ["rejected", 12]],
  ["Driftwood AI", "linkedin", "ML Engineer Intern", 66],
  ["Emberly", "linkedin", "Full Stack Developer", 59],
  ["Foxglove Pay", "linkedin", "Software Engineer", 52],
  ["Granite Cloud", "linkedin", "Cloud Engineer", 45],
  ["Harbor Logic", "linkedin", "Data Engineer", 38],
  // Company careers sites: moderate reply rate
  ["Ironleaf", "greenhouse", "Software Engineer Intern", 82, ["rejected", 5]],
  ["Juniper Analytics", "lever", "Data Analyst", 76],
  ["Kitepost", "workday", "Backend Developer", 70, ["assessment", 6], ["interview", 14], ["rejected", 24]],
  ["Lanternfly", "greenhouse", "Frontend Engineer", 63, ["rejected", 9]],
  ["Meridian Ops", "lever", "DevOps Engineer", 57],
  ["Nimbus Freight", "workday", "Software Developer", 49, ["assessment", 4], ["rejected", 13]],
  ["Oakline", "greenhouse", "Platform Engineer", 42, ["rejected", 15]],
  ["Pebble Robotics", "lever", "Embedded Engineer", 35, ["assessment", 7], ["interview", 15], ["rejected", 22]],
  ["Quillstack", "workday", "Software Engineer", 28],
  // Referrals: few, but most get a human reply
  ["Riverbend Games", "referral", "Gameplay Programmer", 78, ["interview", 3], ["rejected", 12]],
  ["Saltwater Data", "referral", "Data Scientist", 61, ["rejected", 2]],
  ["Thistle Security", "referral", "Security Engineer", 47, ["interview", 5], ["rejected", 16]],
  ["Umbra Studio", "referral", "Frontend Engineer", 33, ["interview", 4], ["rejected", 11]],
  ["Verdant Energy", "referral", "Software Engineer", 26],
];

const ATS_SENDER: Record<Exclude<Channel, "linkedin" | "referral">, string> = {
  greenhouse: "no-reply@us.greenhouse-mail.io",
  lever: "no-reply@hire.lever.co",
  workday: "careers@myworkday.com",
};
const RECRUITERS = ["Maya Chen", "Daniel Osei", "Lena Fischer", "Arjun Mehta", "Sofia Rossi"];

function historyFixtures(): Fixture[] {
  const out: Fixture[] = [];
  HISTORY.forEach(([company, channel, role, appliedAgo, ...replies], i) => {
    const domain = `${company.toLowerCase().replace(/[^a-z]/g, "")}.example`;
    const recruiter = RECRUITERS[i % RECRUITERS.length];
    const recruiterFrom = `${recruiter} <${recruiter.split(" ")[0].toLowerCase()}@${domain}>`;
    const thread = `h${i}`;
    const base = { thread, labels: ["CATEGORY_UPDATES"], archived: true };

    if (channel === "linkedin") {
      out.push({
        ...base, from: "LinkedIn <jobs-noreply@linkedin.com>", daysAgo: appliedAgo,
        subject: `Alex, your application was sent to ${company}`,
        body: `Your application was sent to ${company}\n\n${role}\n${company} · Remote\n\nApplied on LinkedIn. You can track your application in My Jobs.`,
        expect: { stage: "applied", company },
      });
    } else if (channel === "referral") {
      out.push({
        ...base, from: recruiterFrom, daysAgo: appliedAgo,
        subject: `Your referral for ${role} at ${company}`,
        body: `Hi Alex,\n\nThank you for your application for the ${role} role at ${company}. Your friend referred you, and we have received your application. I'll review it this week.\n\n${recruiter}\nRecruiter, ${company}`,
        expect: { stage: "applied", company },
      });
    } else {
      out.push({
        ...base, from: `${company} <${ATS_SENDER[channel]}>`, daysAgo: appliedAgo,
        subject: `Thank you for applying to ${company}`,
        body: `Hi Alex,\n\nThank you for applying for the ${role} position at ${company}. We have received your application and our team will review it shortly.\n\n${company} Recruiting`,
        expect: { stage: "applied", company },
      });
    }

    const replyFrom = channel === "referral" ? recruiterFrom
      : channel === "linkedin" ? `${company} Recruiting <recruiting@${domain}>`
      : `${company} <${ATS_SENDER[channel]}>`;
    for (const [stage, after] of replies) {
      const daysAgo = appliedAgo - after;
      if (stage === "rejected") {
        out.push({
          ...base, from: replyFrom, daysAgo, subject: `Update on your ${company} application`,
          body: `Hi Alex,\n\nThank you for your interest in the ${role} role at ${company}. Unfortunately, we will not be moving forward with your application at this time.\n\nBest,\n${company} Recruiting`,
          expect: { stage: "rejected", company },
        });
      } else if (stage === "assessment") {
        out.push({
          ...base, from: replyFrom, daysAgo, subject: `${company}: online assessment for ${role}`,
          body: `Hi Alex,\n\nThanks for applying to ${company}. As a next step, please complete the online assessment for the ${role} role on HackerRank.\n\n${company} Recruiting`,
          expect: { stage: "assessment", company },
        });
      } else {
        out.push({
          ...base, from: replyFrom, daysAgo, subject: `Interview invitation: ${role} at ${company}`,
          body: `Hi Alex,\n\nWe would like to invite you to a technical interview for the ${role} role at ${company}. Please share your availability for next week.\n\n${company} Recruiting`,
          expect: { stage: "interview", company },
        });
      }
    }
  });
  return out;
}

export const DEMO_ACCOUNT = { _id: "demo", email: "alex.demo@example.com", name: "Alex (demo)" };

export function demoEmails(now = Date.now()): (RawEmail & { expect?: Fixture["expect"] })[] {
  return [...F, ...historyFixtures()].map((f, i) => {
    const { name, email } = parseFromHeader(f.from);
    // spread same-day emails across the day so ordering is stable
    const date = new Date(now - f.daysAgo * 86400e3 - i * 37 * 60e3).toISOString();
    return {
      id: `demo-${i}`,
      threadId: f.thread ? `demo-t-${f.thread}` : `demo-t-${i}`,
      from: f.from,
      fromName: name,
      fromEmail: email,
      to: DEMO_ACCOUNT.email,
      subject: f.subject,
      date,
      snippet: f.body.replace(/\s+/g, " ").slice(0, 140),
      bodyText: f.body,
      labelIds: [...(f.archived ? [] : ["INBOX"]), ...(f.labels || [])],
      listUnsubscribe: f.unsubscribe ? "<mailto:unsubscribe@example.com>" : undefined,
      hasCalendarInvite: f.invite,
      expect: f.expect,
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
}
