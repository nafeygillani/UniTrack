# UniTrack

UniTrack tracks master's programme admissions. It keeps a catalogue of programmes grouped by country and university. It checks the official admission pages every day and alerts you when something changes. It can also check your own transcript against each programme's requirements.

**Live:** https://unitrack-five-chi.vercel.app

## Features

- **Explore.** Browse programmes by country and university, then search and filter by field, degree level and language. To add a programme, paste its official URL. It stays unverified until its own page confirms it.
- **My Tracker.** Track the programmes you care about. Each programme page shows deadlines, fees, language and entry requirements. Every value comes with its status, source link and date checked.
- **Daily research.** Official pages and PDFs are fetched every day and unchanged pages are skipped. An AI model reads the changed pages, and every fact it reports must quote the page word for word. Values are labelled Confirmed, Estimated, To be announced, Unverified or Failed check.
- **Alerts and reports.**
  - Alerts when a date is published or changes, and reminders 30, 7 and 1 day before deadlines.
  - An optional daily email digest.
  - Reports on demand for the whole tracker, a country, a university or a programme.
- **Documents and profile.**
  - Upload transcripts, degree certificates and English test results to private storage.
  - The AI reads your grades, credits, courses and scores, and you review them before anything is saved.
  - An ECTS estimate is shown, labelled as an estimate.
- **Eligibility.** Your confirmed profile is compared with each programme's requirements: GPA, German grade (modified Bavarian formula), subject and total ECTS, degree length, and English tests. Each requirement is marked Meets, Does not meet, Needs verification or Information unavailable, with the reasoning.
- **Sign-in.** Google or an email link.

## Stack

- Next.js 16 (App Router, Cache Components), TypeScript strict, Tailwind v4, shadcn/ui (Base UI)
- Supabase: Postgres with Row Level Security on every table, Auth, private Storage
- Trigger.dev: daily research and background jobs
- DeepSeek, through a single `src/lib/ai` module
- Resend for email, Vercel for hosting

## Run locally

```bash
cp .env.example .env.local   # then fill in the values
npm install
npm run dev                  # http://localhost:3000
npm run trigger:dev          # background jobs, in a second terminal
```

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, lint and unit tests |
| `npm run test:integration` | Row Level Security tests against Supabase |
| `npm run db:push` | Apply migrations in `supabase/migrations` |
| `npm run db:types` | Regenerate database types |
| `npm run db:seed` | Seed the programme catalogue |
| `npm run research` | Run the research agent from the terminal |
| `npm run trigger:deploy` | Deploy background jobs to Trigger.dev |

## Data rules

- Every admission fact has an official source URL, a status and a verification date.
- History is never overwritten. A new value supersedes the old one, and the old one is kept.
- A failed check is never treated as "no change".
- Facts for different admission cycles are kept separate.
