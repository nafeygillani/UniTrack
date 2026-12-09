/**
 * Runs the admissions research agent locally.
 *   npm run research -- --uni bonn --uni polimi      every programme at these universities
 *   npm run research -- --programme bonn/artificial-intelligence
 *   npm run research -- --all [--force]              --force re-reads unchanged pages
 */
import { createDeepseekChat } from "../src/lib/ai/deepseek";
import { researchSources } from "../src/lib/research/pipeline";
import { createServiceClient } from "../src/lib/research/service-client";

const args = process.argv.slice(2);
const values = (flag: string) => args.flatMap((arg, i) => (arg === flag && args[i + 1] ? [args[i + 1]] : []));
const universities = values("--uni");
const programmes = values("--programme");
const all = args.includes("--all");
const force = args.includes("--force");

if (!all && universities.length === 0 && programmes.length === 0) {
  console.error("Choose what to check: --all, --uni <slug> or --programme <uni-slug>/<programme-slug> (repeatable).");
  process.exit(1);
}

const db = createServiceClient();

const deepseekApiKey = process.env.DEEPSEEK_API_KEY || undefined;
if (!deepseekApiKey) console.warn("DEEPSEEK_API_KEY is empty: pages are fetched, but changed pages are not read.\n");

let programmeIds: string[] | undefined;
if (!all) {
  const { data, error } = await db.from("programmes").select("id, slug, university:universities!inner(slug)");
  if (error) throw error;
  const rows = data as unknown as { id: string; slug: string; university: { slug: string } }[];
  programmeIds = rows
    .filter((p) => universities.includes(p.university.slug) || programmes.includes(`${p.university.slug}/${p.slug}`))
    .map((p) => p.id);
  if (programmeIds.length === 0) {
    console.error("No programmes match. Use slugs as in the URL: /explore/<country>/<uni-slug>/<programme-slug>.");
    process.exit(1);
  }
}

const started = Date.now();
const outcomes = await researchSources(
  { db, chat: deepseekApiKey ? createDeepseekChat(deepseekApiKey) : null, deepseekApiKey, log: console.log },
  { programmeIds, force, trigger: "MANUAL" },
);

const count = (status: string) => outcomes.filter((o) => o.status === status).length;
console.log(
  `\n${outcomes.length} sources in ${Math.round((Date.now() - started) / 1000)}s: ` +
    `${count("UPDATED")} read, ${count("UNCHANGED")} unchanged, ${count("FAILED")} failed, ${count("SKIPPED")} skipped; ` +
    `${outcomes.reduce((n, o) => n + o.changes, 0)} facts new or changed.`,
);
