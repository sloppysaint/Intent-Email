# Intent: your job search, tracked from your inbox

Intent connects to Gmail and **builds a job-application tracker automatically**. It finds application confirmations, online assessments, interview invites, offers and rejections, groups them by company, and keeps a board up to date, with deadline countdowns and follow-up reminders.

**[Try the demo →](https://intent-aware.vercel.app/demo/jobs)** (no sign-in needed: it runs the real detection engine on a sample inbox)

![Job tracker](docs/screenshots/tracker.png)

## Features

- **Automatic pipeline.** Emails are classified into *Applied → Assessment → Interview → Offer / Rejected* and merged into one card per application.
- **Works without AI.** The core is a deterministic rules engine: it knows 35+ hiring platforms (Greenhouse, Lever, Workday, Ashby, HackerRank, Codility, LinkedIn…) and extracts company, role, stage and deadlines. An LLM is optional and is only called when the rules are unsure.
- **Deadline radar.** Phrases like "complete within 72 hours" or "the link expires on December 14" become countdowns on the card.
- **Follow-ups written for you.** Applications that go quiet (21 days after applying, 10 after an assessment, 7 after an interview) are flagged. One click writes a follow-up for that stage, addressed to the recruiter who last wrote (never a no-reply address), and saves it as a **Gmail draft in the same thread**. Nothing is sent automatically. After a rejection it offers a polite request for feedback instead.
- **Insights.** A funnel from applied to offer, reply rate by channel (LinkedIn, careers sites, job boards, referrals), how long replies take, weekly activity, and plain-English findings such as "Referrals work best for you: 7 of 8 got a reply, compared with 1 of 9 on LinkedIn".
- **Corrections stick.** Drag a card to another stage, rename it, or remove it. Manual changes are never overwritten by the next sync.
- **Smart inbox.** Every email gets a summary, a label *and the reason for that label*. You can triage with the keyboard (`j`/`k`, `e`, `s`, `u`, `#`).
- **Light and dark themes**, responsive layout, multiple Gmail accounts.

| Application detail | Inbox |
| --- | --- |
| ![Application timeline](docs/screenshots/application.png) | ![Inbox](docs/screenshots/inbox.png) |

## How detection works

```
Gmail ──search query──▶ candidate emails ──▶ rules engine ──▶ (unsure?) ──▶ LLM refine
          (ATS senders +                      stage, company,               JSON mode,
           hiring phrases,                    role, deadline,               falls back to
           last 120 days)                     confidence                    rules on any error
                                                     │
                                                     ▼
                              merge: same Gmail thread → same company + compatible role
                                                     │
                                                     ▼
                         application: stage = furthest stage reached (later rejection wins),
                         next deadline, follow-up flag, timeline
```

- [`lib/jobs/detect.ts`](lib/jobs/detect.ts): rules engine (pure function, runs on the server and in the browser for the demo)
- [`lib/jobs/merge.ts`](lib/jobs/merge.ts): groups emails into applications and derives stage, deadlines and follow-ups
- [`lib/jobs/refine.ts`](lib/jobs/refine.ts): optional LLM pass for low-confidence results
- [`lib/insights.ts`](lib/insights.ts): caching and incremental sync. Each email is analysed once, and removed applications are remembered so they aren't recreated.

The detector is covered by tests over a fixture inbox that includes deliberate traps: job alerts, "interview tips" newsletters, loan applications and promotional "offers". Job boards and practice sites must mention *your* application to count, so their contests, digests, salary reports and course ads are ignored. When the rules improve, the next sync re-checks emails already on the board and removes applications they no longer support, except ones you've edited.

```bash
npm test
```

## Tech stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · NextAuth (Google OAuth) · MongoDB / Mongoose · Gmail REST API · Vitest · optional OpenAI-compatible LLM (Groq / OpenRouter / OpenAI)

## Security and privacy

- OAuth access and refresh tokens are **stored server-side only** and never sent to the browser. All Gmail calls go through authenticated API routes that check the account belongs to the signed-in user.
- Full email bodies are not stored. Only derived data (labels, short summaries, application details) is cached, and disconnecting an account deletes it.
- Email HTML is rendered in a sandboxed iframe with scripts disabled and a restrictive CSP.
- Email content sent to an LLM is wrapped in a prompt that treats it as untrusted data, and the model's output can only fill typed fields.

## Running locally

1. **Google OAuth:** in Google Cloud Console, enable the Gmail API, create an OAuth client (Web), and add `http://localhost:3000/api/auth/callback/google` as a redirect URI. While the consent screen is in *Testing*, add your Gmail address as a test user.
2. **MongoDB:** create a free Atlas cluster and copy its connection string.
3. Configure and run:

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run dev                  # http://localhost:3000
npm run check:live           # optional: verifies MongoDB + LLM credentials
```

## Project structure

```
app/
  page.tsx                 landing page (preview board generated by the real engine)
  dashboard/               signed-in app: inbox + job tracker
  demo/                    same UI on an in-browser sample inbox
  api/                     accounts, emails, jobs, jobs/sync
  components/              AppShell, inbox/, jobs/, ui/
lib/
  jobs/                    detect, merge, refine
  classify.ts              inbox intent rules
  gmail.ts                 Gmail client (token refresh, parsing)
  insights.ts              caching + sync
  demo/emails.ts           fixture inbox (also used by tests)
models/                    Account, EmailInsight, JobApplication
tests/                     detector + merge tests
```

## Roadmap

- Gmail push notifications (Pub/Sub) instead of polling
- Write labels back to Gmail so stages show up in the Gmail mobile app
- Email/Telegram alerts for interviews and deadlines
- Evaluation report: rules vs. LLM accuracy on a labelled dataset
- MCP server so AI agents can query your pipeline
