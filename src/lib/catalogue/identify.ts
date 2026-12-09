/**
 * "Add a programme by URL": works out which programme an official page describes,
 * and whether its university and country are already in the catalogue.
 * Pure functions only, so the prompt, parsing and matching can be unit-tested.
 */
import { z } from "zod";

/** Identification only needs the top of a page; the research agent reads the rest later. */
const MAX_PAGE_CHARS = 30_000;

export const DEGREE_TYPES = ["MASTER_TWO_YEAR", "MASTER_ONE_YEAR", "PROFESSIONAL_MASTER", "OTHER"] as const;
export type DegreeType = (typeof DEGREE_TYPES)[number];

export const DEGREE_TYPE_LABELS: Record<DegreeType, string> = {
  MASTER_TWO_YEAR: "Two-year master's (e.g. MSc, Laurea Magistrale)",
  MASTER_ONE_YEAR: "One-year master's",
  PROFESSIONAL_MASTER: "Professional master (e.g. Italian Master universitario)",
  OTHER: "Other",
};

export type KnownUniversity = { slug: string; name: string; shortName: string | null; website: string | null; countryIso: string };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const IdentificationSchema = z.object({
  is_programme_page: z.boolean(),
  reason: optionalText(300),
  degree_level: z.enum(["MASTER", "BACHELOR", "PHD", "OTHER"]).catch("OTHER"),
  country_iso: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{2}$/))
    .nullish()
    .catch(null),
  country_name: optionalText(80),
  university_name: optionalText(200),
  university_short_name: optionalText(60),
  university_city: optionalText(80),
  university_website: z.url().nullish().catch(null),
  matching_university_slug: optionalText(80),
  programme_name: optionalText(200),
  degree_title: optionalText(80),
  degree_type: z.enum(DEGREE_TYPES).catch("OTHER"),
  language: optionalText(60),
  is_fully_english: z.boolean().nullish().catch(null),
  ects_total: z.number().int().positive().max(600).nullish().catch(null),
  duration_text: optionalText(60),
  fields: z.array(z.string().trim().min(1).max(60)).max(5).catch([]).default([]),
});

export type Identification = z.infer<typeof IdentificationSchema>;

export function buildIdentifyPrompt(page: {
  url: string;
  title: string;
  text: string;
  knownUniversities: KnownUniversity[];
}): { system: string; user: string } {
  const known = page.knownUniversities
    .map((u) => `- ${u.slug}: ${u.name}${u.shortName ? ` (${u.shortName})` : ""}, ${u.countryIso}${u.website ? `, ${u.website}` : ""}`)
    .join("\n");
  const text = page.text.length > MAX_PAGE_CHARS ? page.text.slice(0, MAX_PAGE_CHARS) : page.text;

  const system = `You identify which university study programme an official web page describes, so it can be added to a catalogue of master's programmes.

Rules:
- Use only what the page and its URL show. Do not guess; use null when the page does not say.
- "is_programme_page": true only if the page is about ONE specific study programme (its own page, admission page or call for applications). A list of many programmes, a news item or a general university page is false; then explain why in "reason".
- "degree_level": MASTER for any master's (MSc, MA, Laurea Magistrale, Master universitario), else BACHELOR, PHD or OTHER.
- "degree_type": MASTER_TWO_YEAR (about 120 ECTS / 2 years, incl. Italian Laurea Magistrale), MASTER_ONE_YEAR (about 60-90 ECTS / 1 year), PROFESSIONAL_MASTER (Italian "Master universitario" of 1st/2nd level and similar), or OTHER.
- Names in English when the page gives an English name; otherwise as written on the page.
- "programme_name": the programme's name without the degree, e.g. "Artificial Intelligence" not "MSc in Artificial Intelligence". Put a curriculum or track only if the page is about that one track.
- "degree_title": the degree as written, e.g. "MSc", "M.Sc.", "Laurea Magistrale".
- "country_iso": ISO 3166-1 alpha-2 code of the university's country.
- "university_website": the university's main website (scheme and host only), e.g. "https://www.uni-bonn.de".
- "matching_university_slug": if the university is one of the KNOWN UNIVERSITIES below, its slug; otherwise null.
- "language": main teaching language, e.g. "English". "is_fully_english": true only if the page says it is taught entirely in English.
- "fields": 1-3 short subject areas, e.g. "Artificial Intelligence", "Data Science", "Computer Science".

Answer with JSON only, in exactly this shape:
{"is_programme_page": true, "reason": null, "degree_level": "MASTER", "country_iso": "DE", "country_name": "Germany", "university_name": "...", "university_short_name": "...", "university_city": "...", "university_website": "https://...", "matching_university_slug": null, "programme_name": "...", "degree_title": "MSc", "degree_type": "MASTER_TWO_YEAR", "language": "English", "is_fully_english": true, "ects_total": 120, "duration_text": "2 years", "fields": ["..."]}`;

  const user = `KNOWN UNIVERSITIES:
${known || "(none)"}

PAGE URL: ${page.url}
PAGE TITLE: ${page.title || "(none)"}

PAGE TEXT:
${text}`;

  return { system, user };
}

export function parseIdentification(content: string): Identification {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error("The AI's answer was not valid JSON");
  }
  const parsed = IdentificationSchema.safeParse(json);
  if (!parsed.success) throw new Error(`The AI's answer had an unexpected shape: ${parsed.error.issues[0]?.message ?? ""}`);
  return parsed.data;
}

/**
 * The registrable domain of a host, e.g. "corsi.unibo.it" → "unibo.it",
 * "www.ox.ac.uk" → "ox.ac.uk". Good enough for university sites; not a full public-suffix list.
 */
export function siteDomain(hostOrUrl: string): string {
  let host = hostOrUrl;
  try {
    host = new URL(hostOrUrl.includes("://") ? hostOrUrl : `https://${hostOrUrl}`).hostname;
  } catch {
    // keep as given
  }
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const secondLevel = labels[labels.length - 2];
  const tld = labels[labels.length - 1];
  const keep = tld.length === 2 && ["ac", "co", "edu", "gov", "org", "com", "net"].includes(secondLevel) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Finds the catalogue university a page belongs to. The page's own domain is the
 * strongest signal (an official page lives on the university's site); then the
 * model's pick from the known list; then an exact name match.
 */
export function matchUniversity<U extends KnownUniversity>(
  pageUrl: string,
  identification: Pick<Identification, "matching_university_slug" | "university_name" | "university_short_name" | "university_website">,
  known: U[],
): U | null {
  const pageDomain = siteDomain(pageUrl);
  const byDomain = known.filter((u) => u.website && siteDomain(u.website) === pageDomain);
  if (byDomain.length === 1) return byDomain[0];

  if (identification.matching_university_slug) {
    const bySlug = known.find((u) => u.slug === identification.matching_university_slug);
    if (bySlug) return bySlug;
  }

  const names = [identification.university_name, identification.university_short_name]
    .filter((n): n is string => !!n)
    .map(normalizeName);
  const byName = known.find((u) => [u.name, u.shortName].some((n) => n && names.includes(normalizeName(n))));
  if (byName) return byName;

  if (identification.university_website) {
    const websiteDomain = siteDomain(identification.university_website);
    const byWebsite = known.filter((u) => u.website && siteDomain(u.website) === websiteDomain);
    if (byWebsite.length === 1) return byWebsite[0];
  }
  return null;
}

/** URL-safe slug, e.g. "Università di Pisa" → "universita-di-pisa". */
export function slugify(text: string, maxLength = 60): string {
  const slug = normalizeName(text).replace(/ /g, "-").slice(0, maxLength).replace(/-+$/, "");
  return slug || "programme";
}

/** First slug not in use: "ai", then "ai-2", "ai-3"... */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/**
 * Intake label for a new programme's cycle, following the country's existing
 * label, e.g. "Winter Semester 2026/27" with year "2027/28" → "Winter Semester 2027/28".
 */
export function intakeLabelFor(year: string, example: { intakeLabel: string; academicYear: string } | null): string {
  if (example && example.intakeLabel.includes(example.academicYear)) {
    return example.intakeLabel.replace(example.academicYear, year);
  }
  return `Academic Year ${year}`;
}

/**
 * Rejects URLs the server must not fetch for a user: non-web schemes, credentials
 * in the URL, and local or private-network hosts.
 */
export function checkSubmittedUrl(raw: string): { ok: true; url: string } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, message: "That is not a valid web address." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: "Use an http(s) web address." };
  if (url.username || url.password) return { ok: false, message: "Web addresses with a login in them are not accepted." };
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const privateHost =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.includes(":"); // IPv6 literal
  if (privateHost) return { ok: false, message: "Use the programme's public page on the university website." };
  url.hash = "";
  return { ok: true, url: url.toString() };
}

/**
 * University-wide pages (admissions, deadlines, fees) are stored once per programme.
 * A URL that every existing programme of the university has is such a page, so a
 * new programme there gets it too. Needs at least two programmes to tell.
 */
export function universityWideSources(
  programmes: { sources: { url: string; source_type: string; label: string | null; origin: string; is_active: boolean }[] }[],
): { url: string; source_type: string; label: string | null; origin: string }[] {
  if (programmes.length < 2) return [];
  const [first, ...rest] = programmes;
  return first.sources
    .filter((s) => s.is_active && s.source_type !== "PROGRAMME_PAGE")
    .filter((s) => rest.every((p) => p.sources.some((o) => o.url === s.url && o.is_active)))
    .map(({ url, source_type, label, origin }) => ({ url, source_type, label, origin }));
}

const DEGREE_WORDS = /\b(master of science|master of arts|master s degree|master degree|master s|masters|master|msc|m sc|ma|laurea magistrale|in|of|the)\b/g;

/** Whether two programme names mean the same programme, ignoring degree words ("MSc in AI" = "AI"). */
export function sameProgrammeName(a: string, b: string): boolean {
  const core = (name: string) => normalizeName(name).replace(DEGREE_WORDS, " ").replace(/\s+/g, " ").trim();
  const left = core(a);
  return left.length > 0 && left === core(b);
}
