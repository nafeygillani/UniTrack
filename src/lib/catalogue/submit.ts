import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { z } from "zod";
import { createDeepseekChat } from "@/lib/ai/deepseek";
import { fetchPage } from "@/lib/research/fetch-page";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import type { researchProgrammes } from "@/trigger/research";
import {
  DEGREE_TYPES,
  buildIdentifyPrompt,
  checkSubmittedUrl,
  intakeLabelFor,
  matchUniversity,
  parseIdentification,
  sameProgrammeName,
  slugify,
  uniqueSlug,
  universityWideSources,
  type DegreeType,
  type KnownUniversity,
} from "./identify";
import { programmeHref } from "./queries";

/** What the review form starts from; every field can be corrected by the user. */
export type ProgrammeDraft = {
  url: string;
  countryIso: string;
  countryName: string;
  /** Existing university id, or "" for a new one. */
  universityId: string;
  universityName: string;
  universityShortName: string;
  universityCity: string;
  universityWebsite: string;
  programmeName: string;
  degreeClass: string;
  degreeType: DegreeType;
  language: string;
  isFullyEnglish: "yes" | "no" | "unknown";
  ectsTotal: string;
  durationText: string;
  fields: string;
};

export type CatalogueOptions = {
  countries: { isoCode: string; name: string }[];
  universities: { id: string; name: string; countryIso: string }[];
};

export type ExistingProgramme = { name: string; universityName: string; href: string };

export type PreviewResult =
  | { kind: "error"; message: string }
  | { kind: "existing"; programme: ExistingProgramme }
  | {
      kind: "review";
      draft: ProgrammeDraft;
      options: CatalogueOptions;
      pageTitle: string;
      /** Programmes at the matched university with the same name: likely the same programme under another URL. */
      similar: ExistingProgramme[];
    };

async function signedInUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}

/** Variants of a URL that point at the same page (trailing slash, http/https). */
function urlVariants(url: string): string[] {
  const withoutSlash = url.replace(/\/+$/, "");
  const variants = new Set([url, withoutSlash, `${withoutSlash}/`]);
  for (const v of [...variants]) variants.add(v.replace(/^https:/, "http:")).add(v.replace(/^http:/, "https:"));
  return [...variants];
}

async function findProgrammeByUrl(urls: string[]): Promise<ExistingProgramme | null> {
  const supabase = await createClient();
  const select = "name, slug, university:universities!inner(name, slug, country:countries!inner(iso_code))";
  const { data: byOfficialUrl } = await supabase.from("programmes").select(select).in("official_url", urls).limit(1);
  let match = byOfficialUrl?.[0] ?? null;
  if (!match) {
    // Only the programme's own page identifies it; a shared admissions page belongs to many programmes.
    const { data: bySource } = await supabase
      .from("sources")
      .select(`programme:programmes!inner(${select})`)
      .in("url", urls)
      .eq("source_type", "PROGRAMME_PAGE")
      .limit(1);
    match = bySource?.[0]?.programme ?? null;
  }
  if (!match) return null;
  return {
    name: match.name,
    universityName: match.university.name,
    href: programmeHref(match.university.country.iso_code, match.university.slug, match.slug),
  };
}

async function loadCatalogue(): Promise<{ options: CatalogueOptions; known: (KnownUniversity & { id: string })[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("universities")
    .select("id, slug, name, short_name, official_website, country:countries!inner(iso_code, name)")
    .order("name");
  if (error) throw new Error(`Could not load universities: ${error.message}`);
  const { data: countries, error: countryError } = await supabase.from("countries").select("iso_code, name").order("name");
  if (countryError) throw new Error(`Could not load countries: ${countryError.message}`);
  return {
    options: {
      countries: countries.map((c) => ({ isoCode: c.iso_code, name: c.name })),
      universities: data.map((u) => ({ id: u.id, name: u.name, countryIso: u.country.iso_code })),
    },
    known: data.map((u) => ({
      id: u.id,
      slug: u.slug,
      name: u.name,
      shortName: u.short_name,
      website: u.official_website,
      countryIso: u.country.iso_code,
    })),
  };
}

async function similarProgrammes(universityId: string, name: string): Promise<ExistingProgramme[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("programmes")
    .select("name, slug, curriculum, university:universities!inner(name, slug, country:countries!inner(iso_code))")
    .eq("university_id", universityId);
  return (data ?? [])
    .filter((p) => sameProgrammeName(p.name, name))
    .map((p) => ({
      name: p.curriculum ? `${p.name} (${p.curriculum})` : p.name,
      universityName: p.university.name,
      href: programmeHref(p.university.country.iso_code, p.university.slug, p.slug),
    }));
}

/** Reads the page and proposes a catalogue entry. Saves nothing. */
export async function previewProgrammeUrl(rawUrl: string): Promise<PreviewResult> {
  if (!(await signedInUserId())) return { kind: "error", message: "Please sign in again." };
  const checked = checkSubmittedUrl(rawUrl);
  if (!checked.ok) return { kind: "error", message: checked.message };

  const existing = await findProgrammeByUrl(urlVariants(checked.url));
  if (existing) return { kind: "existing", programme: existing };

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return { kind: "error", message: "The research agent is not configured on this server." };

  const page = await fetchPage(checked.url, { deepseekApiKey: apiKey });
  if (!page.ok) {
    return { kind: "error", message: `Could not open that page (${page.error}). Check the address, or try the programme's English page.` };
  }
  if (page.finalUrl !== checked.url) {
    const redirected = await findProgrammeByUrl(urlVariants(page.finalUrl));
    if (redirected) return { kind: "existing", programme: redirected };
  }

  const { options, known } = await loadCatalogue();
  const chat = createDeepseekChat(apiKey);
  let identification;
  try {
    const prompt = buildIdentifyPrompt({ url: page.finalUrl, title: page.title, text: page.text, knownUniversities: known });
    const answer = await chat({ ...prompt, maxTokens: 1500 });
    identification = parseIdentification(answer.content);
  } catch (error) {
    console.error("identify programme page failed", error);
    return { kind: "error", message: "The agent could not read that page. Please try again in a moment." };
  }

  if (!identification.is_programme_page) {
    return {
      kind: "error",
      message: `That page doesn't look like the page of one study programme${identification.reason ? `: ${identification.reason}` : "."} Paste the programme's own page instead.`,
    };
  }
  if (identification.degree_level !== "MASTER") {
    return { kind: "error", message: "That looks like a bachelor's or PhD programme. UniTrack tracks master's programmes." };
  }

  const university = matchUniversity(page.finalUrl, identification, known);
  const countryIso = university?.countryIso ?? identification.country_iso ?? "";
  const country = options.countries.find((c) => c.isoCode === countryIso);
  const englishFlag = identification.is_fully_english;
  const similar = university && identification.programme_name ? await similarProgrammes(university.id, identification.programme_name) : [];

  return {
    kind: "review",
    pageTitle: page.title,
    similar,
    options,
    draft: {
      url: checked.url,
      countryIso,
      countryName: country?.name ?? identification.country_name ?? "",
      universityId: university?.id ?? "",
      universityName: university?.name ?? identification.university_name ?? "",
      universityShortName: identification.university_short_name ?? "",
      universityCity: identification.university_city ?? "",
      universityWebsite: identification.university_website ?? new URL(page.finalUrl).origin,
      programmeName: identification.programme_name ?? page.title,
      degreeClass: identification.degree_title ?? "",
      degreeType: identification.degree_type,
      language: identification.language ?? "English",
      isFullyEnglish: englishFlag === true ? "yes" : englishFlag === false ? "no" : "unknown",
      ectsTotal: identification.ects_total ? String(identification.ects_total) : "",
      durationText: identification.duration_text ?? "",
      fields: identification.fields.join(", "),
    },
  };
}

const optional = (max: number) => z.string().trim().max(max).default("");

export const ConfirmSchema = z
  .object({
    url: z.string(),
    countryIso: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{2}$/, "Use the two-letter country code, e.g. NL.")),
    countryName: z.string().trim().min(2, "Enter the country's name.").max(80),
    universityId: z.union([z.uuid(), z.literal("")]),
    universityName: optional(200),
    universityShortName: optional(60),
    universityCity: optional(80),
    universityWebsite: z.union([z.url("Enter the university's website, e.g. https://www.tudelft.nl."), z.literal("")]),
    programmeName: z.string().trim().min(2, "Enter the programme's name.").max(200),
    degreeClass: optional(80),
    degreeType: z.enum(DEGREE_TYPES),
    language: z.string().trim().min(2, "Enter the teaching language.").max(60),
    isFullyEnglish: z.enum(["yes", "no", "unknown"]),
    ectsTotal: z.union([z.coerce.number().int().positive().max(600), z.literal("")]),
    durationText: optional(60),
    fields: optional(300),
  })
  .refine((d) => d.universityId !== "" || d.universityName.length >= 3, {
    path: ["universityName"],
    message: "Enter the university's name.",
  });

export type ConfirmInput = z.input<typeof ConfirmSchema>;

export type SaveResult =
  | { ok: true; href: string; researchStarted: boolean }
  | { ok: false; message: string; fieldErrors?: Partial<Record<keyof ProgrammeDraft, string>> };

/** Saves a reviewed programme, tracks it for the submitter and starts its first research run. */
export async function saveSubmittedProgramme(input: ConfirmInput): Promise<SaveResult> {
  const userId = await signedInUserId();
  if (!userId) return { ok: false, message: "Please sign in again." };

  const parsed = ConfirmSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<keyof ProgrammeDraft, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof ProgrammeDraft;
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, message: "Please fix the highlighted fields.", fieldErrors };
  }
  const d = parsed.data;
  const checked = checkSubmittedUrl(d.url);
  if (!checked.ok) return { ok: false, message: checked.message };

  const existing = await findProgrammeByUrl(urlVariants(checked.url));
  if (existing) return { ok: false, message: `${existing.name} at ${existing.universityName} is already in the catalogue.` };

  const db = createAdminClient();

  // Country: existing one wins over the typed name.
  const { data: country } = await db.from("countries").select("id, name").eq("iso_code", d.countryIso).maybeSingle();

  // University: an existing one must be in the chosen country; a new one needs a free slug.
  let universitySlug: string;
  let universityPayload: Record<string, string | null>;
  if (d.universityId) {
    const { data: uni } = await db
      .from("universities")
      .select("id, slug, country:countries!inner(iso_code)")
      .eq("id", d.universityId)
      .maybeSingle();
    if (!uni || uni.country.iso_code !== d.countryIso) {
      return { ok: false, message: "That university is not in the chosen country.", fieldErrors: { universityId: "Pick a university in the chosen country." } };
    }
    universitySlug = uni.slug;
    universityPayload = { id: uni.id };
  } else {
    if (country) {
      const { data: sameName } = await db
        .from("universities")
        .select("id")
        .eq("country_id", country.id)
        .ilike("name", d.universityName)
        .maybeSingle();
      if (sameName) {
        return { ok: false, message: "That university is already in the catalogue.", fieldErrors: { universityId: "Pick it from the list instead." } };
      }
    }
    const { data: slugs } = await db.from("universities").select("slug");
    universitySlug = uniqueSlug(slugify(d.universityShortName || d.universityName), (slugs ?? []).map((s) => s.slug));
    universityPayload = {
      name: d.universityName,
      short_name: d.universityShortName || null,
      slug: universitySlug,
      city: d.universityCity || null,
      official_website: d.universityWebsite || null,
    };
  }

  // Programme slug, unique within its university.
  let takenProgrammeSlugs: string[] = [];
  let sharedSources: { url: string; source_type: string; label: string | null; origin: string }[] = [];
  if (d.universityId) {
    const { data: siblings } = await db
      .from("programmes")
      .select("slug, sources(url, source_type, label, origin, is_active)")
      .eq("university_id", d.universityId);
    takenProgrammeSlugs = (siblings ?? []).map((s) => s.slug);
    sharedSources = universityWideSources(siblings ?? []);
  }
  const programmeSlug = uniqueSlug(slugify(d.programmeName), takenProgrammeSlugs);

  const cycles = await cyclesFor(db, d.countryIso);
  if (cycles.length === 0) return { ok: false, message: "No admission year is set up in the catalogue yet." };

  const payload = {
    user_id: userId,
    official_url: checked.url,
    country: { iso_code: d.countryIso, name: country?.name ?? d.countryName },
    university: universityPayload,
    programme: {
      name: d.programmeName,
      slug: programmeSlug,
      degree_class: d.degreeClass || null,
      degree_type: d.degreeType,
      language: d.language,
      is_fully_english: d.isFullyEnglish === "unknown" ? null : d.isFullyEnglish === "yes",
      ects_total: d.ectsTotal === "" ? null : d.ectsTotal,
      duration_text: d.durationText || null,
      fields: d.fields
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean)
        .slice(0, 5),
      campus: d.universityId ? null : d.universityCity || null,
    },
    sources: [
      { url: checked.url, source_type: "PROGRAMME_PAGE", label: "Official programme page", origin: "USER" },
      ...sharedSources.filter((s) => s.url !== checked.url),
    ],
    cycles,
  };

  const { data: programmeId, error } = await db.rpc("add_submitted_programme", { p: payload as unknown as Json });
  if (error || !programmeId) {
    console.error("add_submitted_programme failed", error);
    return { ok: false, message: "Could not save the programme. Please try again." };
  }

  let researchStarted = false;
  try {
    await tasks.trigger<typeof researchProgrammes>("research-programmes", { programmeIds: [programmeId], trigger: "INGEST" });
    researchStarted = true;
  } catch (triggerError) {
    // The programme is saved and tracked; the daily run will research it.
    console.error("could not start the research run", triggerError);
  }

  return { ok: true, href: programmeHref(d.countryIso, universitySlug, programmeSlug), researchStarted };
}

/** The catalogue's current and previous admission years, labelled like the country's other programmes. */
async function cyclesFor(db: ReturnType<typeof createAdminClient>, countryIso: string) {
  const { data: years } = await db.from("admission_cycles").select("academic_year, is_current").limit(1000);
  const byYear = new Map<string, boolean>();
  for (const y of years ?? []) byYear.set(y.academic_year, (byYear.get(y.academic_year) ?? false) || y.is_current);
  const current = [...byYear].filter(([, isCurrent]) => isCurrent).map(([year]) => year).sort().at(-1);
  if (!current) return [];
  const previous = [...byYear.keys()].filter((y) => y < current).sort().at(-1);

  const { data: example } = await db
    .from("admission_cycles")
    .select("academic_year, intake_label, programme:programmes!inner(university:universities!inner(country:countries!inner(iso_code)))")
    .eq("programme.university.country.iso_code", countryIso)
    .eq("academic_year", current)
    .limit(1)
    .maybeSingle();
  const template = example ? { intakeLabel: example.intake_label, academicYear: example.academic_year } : null;

  return [current, previous]
    .filter((y): y is string => !!y)
    .map((year) => ({ academic_year: year, intake_label: intakeLabelFor(year, template), is_current: year === current }));
}
