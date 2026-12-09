import { createHash } from "node:crypto";
import * as cheerio from "cheerio";

export type PageLink = { url: string; text: string };

export type NormalizedPage = {
  title: string;
  text: string;
  links: PageLink[];
};

/** Elements that never hold admission facts and only add noise for the model. */
const NOISE_SELECTORS = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "iframe",
  "form",
  "header nav",
  "footer",
  "[aria-hidden=true]",
  ".cookie",
  "#cookie",
  "[class*=cookie-banner]",
].join(",");

/** Marks block ends while all other whitespace collapses (a private-use char, so not matched by \s). */
const BLOCK_BREAK = "";

/** Elements after which a line break belongs, so text keeps its structure. */
const BLOCK_SELECTORS =
  "p,div,section,article,li,tr,h1,h2,h3,h4,h5,h6,br,dt,dd,table,ul,ol,blockquote,pre";

/**
 * Turns an HTML page into plain text the model can read and a quote can be
 * matched against, plus every absolute link on the page.
 */
export function normalizeHtml(html: string, pageUrl: string): NormalizedPage {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim();

  const links: PageLink[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    const url = toAbsoluteUrl(href, pageUrl);
    if (!url || seen.has(url)) return;
    seen.add(url);
    links.push({ url, text: collapseWhitespace($(el).text()).slice(0, 200) });
  });

  $(NOISE_SELECTORS).remove();
  // Table cells sit on one line, separated so "Deadline | 15 January" stays readable.
  $("td,th").each((_, el) => {
    $(el).append(" | ");
  });
  // Line breaks in the HTML source are just whitespace; only block elements end a line.
  $(BLOCK_SELECTORS).each((_, el) => {
    $(el).append(BLOCK_BREAK);
  });

  const root = $("main").length ? $("main") : $("body");
  const flat = root.text().replace(/\s+/g, " ").replaceAll(BLOCK_BREAK, "\n");
  const text = cleanText(flat);
  return { title, text, links };
}

/** Collapses runs of spaces, trims each line and drops empty lines. */
export function cleanText(raw: string): string {
  return raw
    .replace(/ /g, " ")
    .split("\n")
    .map((line) => collapseWhitespace(line).replace(/(\s*\|\s*)+$/, ""))
    .filter((line) => line.length > 0)
    .join("\n");
}

function collapseWhitespace(value: string): string {
  return value.replace(/[ \t\r\f\v]+/g, " ").trim();
}

/** Resolves a link against the page; drops mailto:, javascript:, anchors and non-http links. */
export function toAbsoluteUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href.trim(), base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** Stable hash of page text, used to skip the model when nothing changed. */
export function contentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
