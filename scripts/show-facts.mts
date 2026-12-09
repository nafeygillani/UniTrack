/**
 * Prints the current admission facts of some programmes, with status, source and quote, for review.
 *   npm run research:show -- --uni bonn [--uni polimi] [--runs]
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";

const args = process.argv.slice(2);
const universities = args.flatMap((arg, i) => (arg === "--uni" && args[i + 1] ? [args[i + 1]] : []));
const showRuns = args.includes("--runs");

const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: programmes, error } = await db
  .from("programmes")
  .select("id, name, university:universities!inner(slug, name), cycles:admission_cycles(id, academic_year)")
  .in("university.slug", universities);
if (error) throw error;

for (const programme of programmes ?? []) {
  const p = programme as unknown as { id: string; name: string; university: { name: string }; cycles: { id: string; academic_year: string }[] };
  const yearOf = new Map(p.cycles.map((c) => [c.id, c.academic_year]));
  const { data: facts } = await db
    .from("admission_facts")
    .select("field_key, display_value, status, evidence_quote, note, admission_cycle_id, source:sources(url)")
    .in("admission_cycle_id", [...yearOf.keys()])
    .is("superseded_at", null)
    .order("field_key");

  console.log(`\n=== ${p.university.name} – ${p.name} ===`);
  for (const f of facts ?? []) {
    const url = (f.source as { url: string } | null)?.url ?? "(manual/seed)";
    console.log(`\n[${yearOf.get(f.admission_cycle_id)}] ${f.field_key} · ${f.status}`);
    console.log(`  value: ${f.display_value}`);
    if (f.evidence_quote) console.log(`  quote: "${f.evidence_quote}"`);
    if (f.note) console.log(`  note:  ${f.note}`);
    console.log(`  from:  ${url}`);
  }

  if (showRuns) {
    const { data: sources } = await db.from("sources").select("id, url, origin").eq("programme_id", p.id);
    for (const s of sources ?? []) {
      const { data: run } = await db
        .from("monitoring_runs")
        .select("status, prompt_tokens, completion_tokens, summary")
        .eq("source_id", s.id)
        .not("summary", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const summary = run?.summary as { kept?: unknown[]; unverified_quotes?: string[] } | null;
      if (summary?.kept?.length || summary?.unverified_quotes?.length) {
        console.log(`\n  run on ${s.url} (${s.origin}): ${JSON.stringify({ kept: summary.kept, unverified: summary.unverified_quotes })}`);
      }
    }
  }
}
