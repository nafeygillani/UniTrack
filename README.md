# UniTrack

Admissions tracker for master's programmes: Country → University → Programme catalogue, personal tracker, daily source-backed AI research of official admission pages, on-demand reports, and eligibility checks against your own academic documents.

## Stack
- Next.js 16 (App Router, Cache Components), TypeScript strict, Tailwind v4, shadcn/ui (Base UI)
- Supabase: Postgres, Auth (Google + magic link), private Storage
- Trigger.dev: daily monitoring and background jobs
- DeepSeek (`deepseek-flash`) via a single `lib/ai` module

## Develop
```bash
cp .env.example .env.local   # then fill in values
npm install
npm run dev                  # http://localhost:3000
npm run check                # typecheck + lint + unit tests
npm run build
```

## Data rules
Every admission fact has an official source URL, a verification status
(CONFIRMED / ESTIMATED / UNANNOUNCED / UNVERIFIED / FAILED_CHECK) and a verification date.
History is never overwritten; a failed check is never treated as "no change".
