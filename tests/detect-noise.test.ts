// Regression tests for marketing that looks like hiring mail. The emails are paraphrased
// from real false positives (names and details changed), plus real-looking board updates
// that must still count.
import { describe, expect, it } from "vitest";
import { detectJob } from "../lib/jobs/detect";
import { parseFromHeader } from "../lib/text";
import type { RawEmail } from "../lib/types";

const mail = (from: string, subject: string, bodyText: string, extra: Partial<RawEmail> = {}): RawEmail => {
  const { name, email } = parseFromHeader(from);
  return {
    id: subject, threadId: subject, from, fromName: name, fromEmail: email, subject, bodyText,
    snippet: bodyText.slice(0, 100), date: "2026-12-01T10:00:00Z", labelIds: ["INBOX", "CATEGORY_UPDATES"], ...extra,
  };
};

describe("not applications", () => {
  const cases: [string, RawEmail][] = [
    ["practice-site digest", mail("CodePractice <no-reply@codepractice.example>", "CodePractice Weekly Digest",
      "Preparing for your next interview? Join the daily coding challenge and earn a badge. Top picks for you: Hard question.")],
    ["practice-site contest", mail("CodePractice <no-reply@codepractice.example>", "Sam, join the contest and get ready for interview prep!",
      "Compete weekly and win prizes. A chance to interview with us! Real interview questions, top 200 coders win.")],
    ["job-board quiz", mail("Naukri Campus <events@naukri.com>", "naukri campus : Last few days to enroll for Quiz",
      "Will you accept this challenge? AI Skill Assessment. Contests are a great way to learn. Enrol now to win prizes.")],
    ["job-board community post", mail("Glassdoor Community <noreply@glassdoor.com>", "How do I save more on a 125k salary?",
      "Catch up on the latest posts from the community. I'm thinking about applying to a new job offer at a big firm.")],
    ["salary insights", mail("AmbitionBox <reviews@ambitionbox.com>", "Salary & interview insights for Backend Developer roles",
      "Hi Sam, You've applied for Backend Developer on Naukri. Here's what Backend Developers are typically paid. Prepare for the interview: Q1...")],
    ["paid trainee programme", mail("Training Desk <career@skillacademy.example>", "Sam, Java Project Development starts 11 Jan",
      "We sent you an email about our Real-Time Java Developer Trainee Program. Join us as a trainee, get an offer letter and present this project in your interview.")],
    ["LinkedIn job recommendations", mail("LinkedIn <jobs-listings@linkedin.com>", "Software engineer: Acme is hiring",
      "Jobs similar to your search. Acme is hiring a Software Engineer. Apply now.", { listUnsubscribe: "<x>" })],
  ];
  for (const [name, e] of cases) {
    it(name, () => {
      const d = detectJob(e);
      expect(d.isJob, d.reasons.join(" | ")).toBe(false);
    });
  }
});

describe("real updates from job boards still count", () => {
  it("LinkedIn Easy Apply confirmation", () => {
    const d = detectJob(mail("LinkedIn <jobs-noreply@linkedin.com>", "Sam, your application was sent to Updatrr",
      "Your application was sent to Updatrr Software Developer Updatrr Gurgaon View job", { listUnsubscribe: "<x>" }));
    expect(d.isJob).toBe(true);
    expect(d.stage).toBe("applied");
    expect(d.company).toBe("Updatrr");
  });

  it("Naukri shortlist from a recruiter", () => {
    const d = detectJob(mail("Naukri <info@naukri.com>", "You have been shortlisted by Brightpath Tech",
      "Hi Sam, Brightpath Tech has shortlisted your application for the Java Developer role. The recruiter would like to schedule an interview with you."));
    expect(d.isJob).toBe(true);
  });

  it("Indeed rejection", () => {
    const d = detectJob(mail("Indeed <no-reply@indeed.com>", "An update on your application to Lumen Co",
      "Thank you for your application for the Data Analyst position at Lumen Co. Unfortunately, we will not be moving forward with your candidacy."));
    expect(d.isJob).toBe(true);
    expect(d.stage).toBe("rejected");
  });

  it("a recruiter's email about a role named after a filtered word", () => {
    const d = detectJob(mail("Priya Nair <priya@orbit.example>", "Interview for the Community Manager position",
      "Hi Sam, thanks for applying to Orbit. We'd like to invite you to an interview for the Community Manager role next Tuesday."));
    expect(d.isJob).toBe(true);
    expect(d.stage).toBe("interview");
  });
});

describe("summaries", () => {
  it("drop links and tracking parameters", async () => {
    const { extractiveSummary } = await import("../lib/text");
    const s = extractiveSummary("Your application was sent to Acme. View job: https://www.linkedin.com/comm/jobs/view/1/?trk=a.b lang=en&lipi=urn%3Ali%3Apage%3Aemail_x%3BQiiZ Thanks for applying to the Backend role.");
    expect(s).not.toMatch(/lipi|https?:|%3A/);
    expect(s).toContain("Your application was sent to Acme.");
  });
});
