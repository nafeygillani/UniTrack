/**
 * Debug helper: shows what the research agent "sees" for one or more URLs.
 *   npm run research:fetch -- <url> [more urls] [--full]
 */
import { fetchPage } from "../src/lib/research/fetch-page";

const args = process.argv.slice(2);
const full = args.includes("--full");
const urls = args.filter((arg) => !arg.startsWith("--"));
if (urls.length === 0) {
  console.error("Usage: npm run research:fetch -- <url> [more urls] [--full]");
  process.exit(1);
}

for (const url of urls) {
  const started = Date.now();
  const result = await fetchPage(url, { deepseekApiKey: process.env.DEEPSEEK_API_KEY || undefined });
  const ms = Date.now() - started;
  if (!result.ok) {
    console.log(`FAIL  ${url}\n      HTTP ${result.httpStatus ?? "-"} · ${result.error} · ${ms}ms`);
    continue;
  }
  console.log(
    `OK    ${url}\n      ${result.method} · HTTP ${result.httpStatus ?? "-"} · ${result.text.length} chars · ${result.links.length} links · ${ms}ms`,
  );
  if (result.title) console.log(`      title: ${result.title.slice(0, 100)}`);
  console.log(full ? result.text : `      ${result.text.slice(0, 400).replace(/\n/g, " / ")}`);
}
