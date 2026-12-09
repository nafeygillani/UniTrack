/**
 * Load the starting catalogue (scripts/seed/catalogue.json) into Supabase.
 *   npm run db:seed
 *
 * Safe to re-run: rows are upserted on their natural keys, and a seeded fact is
 * only added when that field has no current value yet, so it never overwrites
 * what the research agent (or an admin) has recorded since.
 * Uses the server-only secret key from .env.local; prints counts only.
 */
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import catalogue from "./seed/catalogue.json" with { type: "json" };
import type { Database } from "../src/lib/supabase/database.types";

const CURRENT_YEAR = "2027/28";
const PREVIOUS_YEAR = "2026/27";

const SourceSchema = z.object({
  url: z.url(),
  type: z.enum([
    "PROGRAMME_PAGE",
    "ADMISSIONS_PAGE",
    "ADMISSION_CALL",
    "APPLICATION_PORTAL",
    "INTERNATIONAL_PAGE",
    "FEES_PAGE",
    "FAQ",
    "OTHER",
  ]),
  label: z.string(),
});

const FactSchema = z.object({
  field_key: z.string().regex(/^[a-z_]+$/),
  display_value: z.string(),
  note: z.string(),
});

const ProgrammeSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  degree: z.string(),
  degree_class: z.string().optional(),
  national_code: z.string().optional(),
  curriculum: z.string().optional(),
  campus: z.string().optional(),
  ects_total: z.number().int().positive().optional(),
  language: z.string().optional(),
  is_fully_english: z.boolean().optional(),
  fields: z.array(z.string()),
  official_url: z.url(),
  sources: z.array(SourceSchema).optional(),
  notes: z.string().optional(),
  /** Overrides the country's intake label, e.g. "Summer Semester {spring_year}" for a summer-only programme. */
  intake_label: z.string().includes("{").optional(),
});

const UniversitySchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  short_name: z.string(),
  city: z.string(),
  official_website: z.url(),
  description: z.string().optional(),
  sources: z.array(SourceSchema).optional(),
  facts: z.array(FactSchema).optional(),
  programmes: z.array(ProgrammeSchema).min(1),
});

const CatalogueSchema = z.object({
  countries: z.array(
    z.object({
      iso_code: z.string().length(2),
      name: z.string(),
      intake_label: z.string().includes("{year}"),
      universities: z.array(UniversitySchema),
    }),
  ),
});

const data = CatalogueSchema.parse(catalogue);

/** "{year}" → "2027/28"; "{spring_year}" → "2028" (a summer semester starts in spring of the second year). */
function intakeLabel(template: string, year: string): string {
  return template.replace("{year}", year).replace("{spring_year}", String(Number(year.slice(0, 4)) + 1));
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local");
  process.exit(1);
}
const db = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) {
    throw new Error(`${what}: ${result.error?.message ?? "no data returned"}`);
  }
  return result.data as NonNullable<T>;
}

const counts = { countries: 0, universities: 0, programmes: 0, sources: 0, cycles: 0, factsAdded: 0 };

for (const country of data.countries) {
  const { id: countryId } = check(
    await db
      .from("countries")
      .upsert({ iso_code: country.iso_code, name: country.name }, { onConflict: "iso_code" })
      .select("id")
      .single(),
    `country ${country.iso_code}`,
  );
  counts.countries++;

  for (const uni of country.universities) {
    const { id: universityId } = check(
      await db
        .from("universities")
        .upsert(
          {
            country_id: countryId,
            slug: uni.slug,
            name: uni.name,
            short_name: uni.short_name,
            city: uni.city,
            official_website: uni.official_website,
            description: uni.description ?? null,
          },
          { onConflict: "slug" },
        )
        .select("id")
        .single(),
      `university ${uni.slug}`,
    );
    counts.universities++;

    for (const p of uni.programmes) {
      const { id: programmeId } = check(
        await db
          .from("programmes")
          .upsert(
            {
              university_id: universityId,
              slug: p.slug,
              name: p.name,
              degree_level: "MASTER",
              degree_type: "MASTER_TWO_YEAR",
              curriculum: p.curriculum ?? null,
              national_code: p.national_code ?? null,
              degree_class: p.degree_class ?? null,
              campus: p.campus ?? uni.city,
              duration_text: "2 years",
              ects_total: p.ects_total ?? null,
              language: p.language ?? "English",
              is_fully_english: p.is_fully_english ?? null,
              fields: p.fields,
              official_url: p.official_url,
              notes: p.notes ?? null,
            },
            { onConflict: "university_id,slug" },
          )
          .select("id")
          .single(),
        `programme ${uni.slug}/${p.slug}`,
      );
      counts.programmes++;

      const sources = [
        { url: p.official_url, type: "PROGRAMME_PAGE" as const, label: "Official programme page" },
        ...(p.sources ?? []),
        ...(uni.sources ?? []),
      ];
      const sourceRows = sources.map((s) => ({
        programme_id: programmeId,
        url: s.url,
        source_type: s.type,
        label: s.label,
      }));
      check(
        await db.from("sources").upsert(sourceRows, { onConflict: "programme_id,url" }).select("id"),
        `sources ${uni.slug}/${p.slug}`,
      );
      counts.sources += sourceRows.length;

      const cycles = check(
        await db
          .from("admission_cycles")
          .upsert(
            [CURRENT_YEAR, PREVIOUS_YEAR].map((year) => ({
              programme_id: programmeId,
              academic_year: year,
              intake_label: intakeLabel(p.intake_label ?? country.intake_label, year),
              applicant_category: "NON_EU",
              is_current: year === CURRENT_YEAR,
            })),
            { onConflict: "programme_id,academic_year,applicant_category" },
          )
          .select("id, academic_year"),
        `cycles ${uni.slug}/${p.slug}`,
      );
      counts.cycles += cycles.length;
      const currentCycle = cycles.find((c) => c.academic_year === CURRENT_YEAR);
      if (!currentCycle) throw new Error(`no current cycle for ${uni.slug}/${p.slug}`);

      for (const fact of uni.facts ?? []) {
        const existing = check(
          await db
            .from("admission_facts")
            .select("id")
            .eq("admission_cycle_id", currentCycle.id)
            .eq("field_key", fact.field_key)
            .is("superseded_at", null),
          "existing fact lookup",
        );
        if (existing.length > 0) continue;
        check(
          await db
            .from("admission_facts")
            .insert({
              admission_cycle_id: currentCycle.id,
              field_key: fact.field_key,
              status: "UNVERIFIED",
              display_value: fact.display_value,
              note: fact.note,
            })
            .select("id"),
          `fact ${fact.field_key} for ${uni.slug}/${p.slug}`,
        );
        counts.factsAdded++;
      }
    }
  }
}

console.log("Catalogue seeded:", counts);
