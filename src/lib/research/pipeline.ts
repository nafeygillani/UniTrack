import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatJson } from "../ai/deepseek";
import type { Database, Json } from "../supabase/database.types";
import { decide, type CandidateFact, type CurrentFact } from "./decide";
import { EXTRACTOR_VERSION, extractFacts, type ExtractedFact } from "./extract";
import { fetchPage, type FetchResult } from "./fetch-page";
import { candidateLinks, canonicalUrl } from "./links";
import { contentHash } from "./normalize";
import { quoteAppearsIn } from "./quote";
import { isOwnPage, pageNamesProgramme } from "./verify";

type Db = SupabaseClient<Database>;
type FactStatus = CandidateFact["status"];

/** At most this many sources per programme are added automatically from links. */
export const MAX_DISCOVERED_PER_PROGRAMME = 3;
/** Longer than one source can take (fetch + fallback + model retries), so only dead runs are released. */
const STALE_RUN_MS = 45 * 60_000;

export type ResearchDeps = {
  db: Db;
  /** null when no DeepSeek key is configured: pages are still fetched and hashed, but not read. */
  chat: ChatJson | null;
  deepseekApiKey?: string;
  log?: (message: string) => void;
};

export type ResearchOptions = {
  sourceIds?: string[];
  programmeIds?: string[];
  trigger?: "SCHEDULE" | "MANUAL" | "INGEST";
  /** Re-read pages even if their text has not changed. */
  force?: boolean;
  concurrency?: number;
};

export type SourceOutcome = {
  sourceId: string;
  url: string;
  programme: string;
  status: "UNCHANGED" | "UPDATED" | "FAILED" | "SKIPPED";
  changes: number;
  detail: string;
};

const SOURCE_SELECT = `
  id, url, label, source_type, origin, content_hash, extractor_version, is_active,
  programme:programmes!inner (
    id, name, degree_class, degree_type, status, official_url,
    university:universities!inner ( id, name, official_website, is_verified, country:countries!inner ( id, iso_code, name, is_verified ) ),
    cycles:admission_cycles ( id, academic_year, intake_label, is_current )
  )
`;

type SourceRow = {
  id: string;
  url: string;
  label: string | null;
  source_type: Database["public"]["Enums"]["source_type"];
  origin: string;
  content_hash: string | null;
  extractor_version: string | null;
  is_active: boolean;
  programme: {
    id: string;
    name: string;
    degree_class: string | null;
    degree_type: Database["public"]["Enums"]["degree_type"];
    status: Database["public"]["Enums"]["programme_status"];
    official_url: string | null;
    university: {
      id: string;
      name: string;
      official_website: string | null;
      is_verified: boolean;
      country: { id: string; iso_code: string; name: string; is_verified: boolean };
    };
    cycles: { id: string; academic_year: string; intake_label: string; is_current: boolean }[];
  };
};

/** Checks every selected active source once. Pages shared by several programmes are downloaded once. */
export async function researchSources(deps: ResearchDeps, options: ResearchOptions = {}): Promise<SourceOutcome[]> {
  const { db } = deps;
  let query = db.from("sources").select(SOURCE_SELECT).eq("is_active", true);
  if (options.sourceIds?.length) query = query.in("id", options.sourceIds);
  if (options.programmeIds?.length) query = query.in("programme_id", options.programmeIds);
  const { data, error } = await query.order("created_at");
  // supabase-js reports network failures as "TypeError: fetch failed"; details holds the cause.
  if (error) throw new Error(`Could not load sources: ${error.message}${error.details ? ` (${error.details})` : ""}`);
  const sources = (data ?? []) as unknown as SourceRow[];

  // A worker that died mid-run leaves its run RUNNING, which would block the
  // source forever (one active run per source). Release runs older than any
  // real check can take.
  if (sources.length > 0) {
    await db
      .from("monitoring_runs")
      .update({ status: "FAILED", completed_at: new Date().toISOString(), error_details: "Abandoned: the worker stopped before finishing" })
      .in("status", ["QUEUED", "RUNNING"])
      .lt("started_at", new Date(Date.now() - STALE_RUN_MS).toISOString())
      .in("source_id", sources.map((s) => s.id));
  }

  const pageCache = new Map<string, Promise<FetchResult>>();
  const fetchOnce = (url: string) => {
    let pending = pageCache.get(url);
    if (!pending) {
      pending = fetchPage(url, { deepseekApiKey: deps.deepseekApiKey });
      pageCache.set(url, pending);
    }
    return pending;
  };

  // Sources of one programme write to the same facts, so they run one after
  // another; different programmes run in parallel.
  const byProgramme = new Map<string, SourceRow[]>();
  for (const source of sources) {
    const group = byProgramme.get(source.programme.id) ?? [];
    group.push(source);
    byProgramme.set(source.programme.id, group);
  }

  const outcomes: SourceOutcome[] = [];
  const queue = [...byProgramme.values()];
  const workers = Array.from({ length: Math.max(1, options.concurrency ?? 4) }, async () => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      for (const source of group) {
        const outcome = await researchOneSource(deps, source, fetchOnce, options);
        deps.log?.(`${outcome.status.padEnd(9)} ${outcome.programme} · ${outcome.url} · ${outcome.detail}`);
        outcomes.push(outcome);
      }
    }
  });
  await Promise.all(workers);
  return outcomes;
}

async function researchOneSource(
  deps: ResearchDeps,
  source: SourceRow,
  fetchOnce: (url: string) => Promise<FetchResult>,
  options: ResearchOptions,
): Promise<SourceOutcome> {
  const { db } = deps;
  const programme = source.programme;
  const base = { sourceId: source.id, url: source.url, programme: `${programme.university.name} – ${programme.name}` };
  const startedAt = new Date().toISOString();

  // One active run per source (unique index), so the same page is never researched twice at once.
  const { data: run, error: runError } = await db
    .from("monitoring_runs")
    .insert({ source_id: source.id, programme_id: programme.id, trigger: options.trigger ?? "MANUAL", status: "RUNNING", started_at: startedAt })
    .select("id")
    .single();
  if (runError || !run) {
    return { ...base, status: "SKIPPED", changes: 0, detail: runError?.code === "23505" ? "Already being checked" : `Could not start run: ${runError?.message}` };
  }

  const finishRun = async (patch: Database["public"]["Tables"]["monitoring_runs"]["Update"]) => {
    await db.from("monitoring_runs").update({ completed_at: new Date().toISOString(), ...patch }).eq("id", run.id);
  };
  const markSourceFailed = async (message: string) => {
    await db
      .from("sources")
      .update({ last_checked_at: new Date().toISOString(), last_check_status: "FAILED", last_error: message })
      .eq("id", source.id);
  };

  try {
    const page = await fetchOnce(source.url);
    if (!page.ok) {
      const gone = source.origin === "DISCOVERED" && (page.httpStatus === 404 || page.httpStatus === 410);
      const message = `Could not fetch the page: ${page.error}${gone ? " (link the agent found itself; switched off)" : ""}`;
      await markSourceFailed(message);
      // A dead link the agent added is not retried daily and frees its slot. Seeded pages stay on for review.
      if (gone) await db.from("sources").update({ is_active: false }).eq("id", source.id);
      await finishRun({ status: "FAILED", error_details: message });
      return { ...base, status: "FAILED", changes: 0, detail: message };
    }

    const now = new Date().toISOString();
    const hash = contentHash(page.text);
    const unchanged = !options.force && hash === source.content_hash && source.extractor_version === EXTRACTOR_VERSION;

    if (unchanged) {
      // Same text as last time: the facts it supports are still current.
      await db
        .from("admission_facts")
        .update({ verified_at: now })
        .eq("source_id", source.id)
        .is("superseded_at", null)
        .in("status", ["CONFIRMED", "ESTIMATED", "UNANNOUNCED"]);
      await db
        .from("sources")
        .update({ last_checked_at: now, last_successful_check_at: now, last_check_status: "SUCCESS", last_error: null })
        .eq("id", source.id);
      await finishRun({ status: "SUCCEEDED", content_changed: false, fetch_method: page.method });
      const verified = await verifyListing(db, source, page.title, page.text);
      return { ...base, status: "UNCHANGED", changes: 0, detail: `No change (${page.method})${verified ? ", listing verified" : ""}` };
    }

    const snapshot = await saveSnapshot(db, source.id, hash, page);

    if (!deps.chat) {
      const message = "Page changed but no DeepSeek API key is configured, so it was not read.";
      await markSourceFailed(message);
      await finishRun({ status: "FAILED", content_changed: true, fetch_method: page.method, error_details: message });
      return { ...base, status: "FAILED", changes: 0, detail: message };
    }

    const cycles = programme.cycles;
    const current = cycles.find((c) => c.is_current) ?? null;
    if (!current) throw new Error("Programme has no current admission cycle");
    const previous = cycles.filter((c) => !c.is_current).sort((a, b) => b.academic_year.localeCompare(a.academic_year))[0] ?? null;
    const cycleByYear = new Map(cycles.map((c) => [c.academic_year, c]));

    const { data: storedRows, error: storedError } = await db
      .from("admission_facts")
      .select("id, admission_cycle_id, field_key, display_value, value, status, source_id, created_by")
      .in("admission_cycle_id", cycles.map((c) => c.id))
      .is("superseded_at", null);
    if (storedError) throw new Error(`Could not load stored facts: ${storedError.message}`);
    const stored = new Map((storedRows ?? []).map((row) => [`${row.admission_cycle_id}|${row.field_key}`, row]));
    const yearOfCycle = new Map(cycles.map((c) => [c.id, c.academic_year]));

    const { data: programmeSources } = await db.from("sources").select("url, origin, is_active").eq("programme_id", programme.id);
    // Only active discovered pages count; ones found irrelevant are switched off and free their slot.
    const discoveredCount = (programmeSources ?? []).filter((s) => s.origin === "DISCOVERED" && s.is_active).length;
    const canDiscover = source.origin !== "DISCOVERED" && discoveredCount < MAX_DISCOVERED_PER_PROGRAMME;
    const siteUrls = [source.url, page.finalUrl, programme.university.official_website].filter((u): u is string => !!u);
    const links = canDiscover ? candidateLinks(page.links, siteUrls, (programmeSources ?? []).map((s) => s.url)) : [];

    const extraction = await extractFacts(
      {
        programmeName: programme.name,
        universityName: programme.university.name,
        countryIso: programme.university.country.iso_code,
        countryName: programme.university.country.name,
        degreeLabel: programme.degree_class ?? "Master's",
        currentCycle: { academicYear: current.academic_year, intakeLabel: current.intake_label },
        previousCycle: previous ? { academicYear: previous.academic_year, intakeLabel: previous.intake_label } : null,
        pageUrl: page.finalUrl,
        pageTitle: page.title,
        pageText: page.text,
        candidateLinks: links,
        storedFacts: (storedRows ?? [])
          .filter((row) => row.display_value)
          .map((row) => ({ fieldKey: row.field_key, academicYear: yearOfCycle.get(row.admission_cycle_id) ?? "", value: row.display_value! })),
      },
      deps.chat,
    );

    const summary = {
      page_relevant: extraction.pageRelevant,
      truncated: extraction.truncated,
      found: extraction.facts.length,
      inserted: [] as string[],
      replaced: [] as string[],
      reverified: [] as string[],
      kept: [] as { field: string; reason: string; found: string; stored: string | null }[],
      unverified_quotes: [] as string[],
      discovered: [] as string[],
      errors: [] as string[],
    };

    for (const fact of extraction.facts) {
      const cycle = cycleByYear.get(fact.academic_year);
      if (!cycle) continue;
      const label = `${fact.field_key} (${fact.academic_year})`;
      const status = statusFor(fact, page.text);
      if (status === "UNVERIFIED") summary.unverified_quotes.push(label);

      const existing = stored.get(`${cycle.id}|${fact.field_key}`) ?? null;
      const currentFact: CurrentFact | null = existing && {
        id: existing.id,
        displayValue: existing.display_value,
        date: dateOf(existing.value),
        status: existing.status,
        sourceId: existing.source_id,
        createdBy: existing.created_by,
      };
      // An unannounced value has no date, whatever the model put there.
      const date = status === "UNANNOUNCED" ? null : (fact.date ?? null);
      const candidate: CandidateFact = { displayValue: fact.value, date, status, sourceId: source.id, relation: fact.relation };
      const decision = decide(candidate, currentFact);

      if (decision.action === "insert" || decision.action === "replace") {
        try {
          const newFact = {
            admission_cycle_id: cycle.id,
            field_key: fact.field_key,
            value: { text: fact.value, date, year_stated: fact.year_stated } satisfies Json,
            display_value: fact.value,
            status,
            source_id: source.id,
            snapshot_id: snapshot.id,
            evidence_quote: fact.quote ?? null,
            note: noteFor(fact, status),
            retrieved_at: now,
            verified_at: status === "UNVERIFIED" ? null : now,
          };
          const newId = await writeFact(db, decision.action === "replace" ? currentFact!.id : null, newFact);
          await db.from("change_history").insert({
            admission_cycle_id: cycle.id,
            field_key: fact.field_key,
            previous_fact_id: currentFact?.id ?? null,
            new_fact_id: newId,
            previous_value: currentFact?.displayValue ?? null,
            new_value: fact.value,
            previous_status: currentFact?.status ?? null,
            new_status: status,
            source_id: source.id,
            is_significant: decision.significant,
          });
          (decision.action === "insert" ? summary.inserted : summary.replaced).push(label);
        } catch (error) {
          // One field failing must not lose the others; the page is re-read next time.
          summary.errors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else if (decision.action === "reverify") {
        await db.from("admission_facts").update({ verified_at: now, retrieved_at: now }).eq("id", currentFact!.id);
        summary.reverified.push(label);
      } else {
        summary.kept.push({ field: label, reason: decision.reason, found: fact.value, stored: currentFact?.displayValue ?? null });
      }
    }

    // Auto-add up to MAX_DISCOVERED_PER_PROGRAMME same-site links the model picked.
    for (const link of extraction.links.slice(0, Math.max(0, MAX_DISCOVERED_PER_PROGRAMME - discoveredCount))) {
      const known = (programmeSources ?? []).some((s) => canonicalUrl(s.url) === canonicalUrl(link.url));
      if (known) continue;
      const { error: linkError } = await db.from("sources").insert({
        programme_id: programme.id,
        url: link.url,
        label: link.reason || null,
        source_type: /\.pdf($|\?)/i.test(link.url) ? "ADMISSION_CALL" : "OTHER",
        origin: "DISCOVERED",
        discovered_from: source.id,
      });
      if (!linkError) summary.discovered.push(link.url);
    }

    const changes = summary.inserted.length + summary.replaced.length;
    const saveError = summary.errors.length ? `Some facts could not be saved: ${summary.errors.join("; ")}` : null;
    await db
      .from("sources")
      .update({
        // Without the hash the next run re-reads the page and retries the failed facts.
        ...(saveError ? {} : { content_hash: hash, extractor_version: EXTRACTOR_VERSION }),
        last_checked_at: now,
        last_successful_check_at: now,
        last_check_status: "SUCCESS",
        last_error: saveError,
        // A page the agent added itself that turns out to say nothing useful is not checked again.
        ...(source.origin === "DISCOVERED" && !extraction.pageRelevant ? { is_active: false } : {}),
      })
      .eq("id", source.id);
    await finishRun({
      status: "SUCCEEDED",
      content_changed: true,
      changes_detected: changes,
      fetch_method: page.method,
      prompt_tokens: extraction.usage.promptTokens,
      completion_tokens: extraction.usage.completionTokens,
      summary: summary as unknown as Json,
    });

    const verified = await verifyListing(db, source, page.title, page.text);
    const parts = [
      `${extraction.facts.length} found`,
      `${changes} new/changed`,
      summary.reverified.length ? `${summary.reverified.length} re-verified` : null,
      summary.kept.length ? `${summary.kept.length} kept` : null,
      summary.discovered.length ? `${summary.discovered.length} links added` : null,
      summary.errors.length ? `${summary.errors.length} not saved: ${summary.errors.join("; ")}` : null,
      extraction.pageRelevant ? null : "page not relevant",
      verified ? "listing verified" : null,
    ].filter(Boolean);
    return { ...base, status: "UPDATED", changes, detail: `${parts.join(", ")} (${page.method})` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markSourceFailed(message);
    await finishRun({ status: "FAILED", error_details: message });
    return { ...base, status: "FAILED", changes: 0, detail: message };
  }
}

/**
 * Marks an unverified programme ACTIVE once its own official page, just read
 * successfully, names it in its title or text; its university and country
 * (unverified when a user added them) are then verified too. Returns true when
 * the programme changed.
 */
async function verifyListing(db: Db, source: SourceRow, pageTitle: string, pageText: string): Promise<boolean> {
  const programme = source.programme;
  if (!isOwnPage(source, programme.official_url)) return false;
  if (!pageNamesProgramme(programme.name, `${pageTitle}\n${pageText}`)) return false;
  const university = programme.university;
  if (!university.is_verified) await db.from("universities").update({ is_verified: true }).eq("id", university.id);
  if (!university.country.is_verified) await db.from("countries").update({ is_verified: true }).eq("id", university.country.id);
  if (programme.status !== "UNVERIFIED") return false;
  // Filtered on status again, so a programme an admin set NOT_OFFERED or DISCONTINUED meanwhile is left alone.
  const { data } = await db.from("programmes").update({ status: "ACTIVE" }).eq("id", programme.id).eq("status", "UNVERIFIED").select("id");
  return (data?.length ?? 0) > 0;
}

/**
 * CONFIRMED needs the quote on the page and a stated year; a recurring rule without a year is
 * ESTIMATED; the page saying it is not published yet is UNANNOUNCED (also only with the quote).
 */
export function statusFor(
  fact: Pick<ExtractedFact, "quote" | "year_stated"> & { unannounced?: boolean; value?: string },
  pageText: string,
): FactStatus {
  if (!quoteAppearsIn(fact.quote, pageText)) return "UNVERIFIED";
  // The prompt's wording for unannounced values; trusted even when the model forgets the flag.
  if (fact.unannounced || /^to be announced\b/i.test(fact.value?.trim() ?? "")) return "UNANNOUNCED";
  return fact.year_stated ? "CONFIRMED" : "ESTIMATED";
}

function noteFor(fact: ExtractedFact, status: FactStatus): string | null {
  const notes = [fact.note?.trim() || null];
  if (status === "ESTIMATED") notes.push("The page states this as a recurring rule without naming the year.");
  if (status === "UNVERIFIED") notes.push("The agent's quote could not be found on the page, so this is not confirmed.");
  return notes.filter(Boolean).join(" ") || null;
}

function dateOf(value: Json | null): string | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const date = value.date;
    return typeof date === "string" ? date : null;
  }
  return null;
}

/** Stores the page text for audit, reusing the latest snapshot when the text is identical. */
async function saveSnapshot(
  db: Db,
  sourceId: string,
  hash: string,
  page: Extract<FetchResult, { ok: true }>,
): Promise<{ id: string }> {
  const { data: latest } = await db
    .from("source_snapshots")
    .select("id, content_hash")
    .eq("source_id", sourceId)
    .order("fetched_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest?.content_hash === hash) return { id: latest.id };

  const { data, error } = await db
    .from("source_snapshots")
    .insert({ source_id: sourceId, http_status: page.httpStatus, fetch_method: page.method, content_hash: hash, content_text: page.text })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Could not save snapshot: ${error?.message}`);
  return data;
}

async function writeFact(
  db: Db,
  oldId: string | null,
  fact: Database["public"]["Tables"]["admission_facts"]["Insert"],
): Promise<string> {
  if (oldId) {
    const { data, error } = await db.rpc("supersede_fact", { p_old_id: oldId, p_fact: fact as unknown as Json });
    if (error || !data) throw new Error(`Could not replace fact ${fact.field_key}: ${error?.message}`);
    return data;
  }
  const { data, error } = await db.from("admission_facts").insert(fact).select("id").single();
  if (error || !data) throw new Error(`Could not save fact ${fact.field_key}: ${error?.message}`);
  return data.id;
}
