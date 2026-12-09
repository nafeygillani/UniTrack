import { canonicalUrl } from "./links";
import { normalizeForMatch } from "./quote";

/**
 * A listing is verified when the programme's own official page is read
 * successfully and names the programme. Deterministic: no model judgement.
 */

/** Lowercase words only: "&" reads as "and", punctuation and dashes become spaces. */
function words(value: string): string {
  return normalizeForMatch(value)
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** True when the page (title and text) contains the programme's full name as whole words. */
export function pageNamesProgramme(programmeName: string, pageText: string): boolean {
  const name = words(programmeName);
  if (name.length < 4) return false;
  return ` ${words(pageText)} `.includes(` ${name} `);
}

/** The programme's own page: typed as its programme page, or the URL it was listed with. */
export function isOwnPage(source: { url: string; source_type: string }, officialUrl: string | null): boolean {
  if (source.source_type === "PROGRAMME_PAGE") return true;
  return !!officialUrl && canonicalUrl(source.url) === canonicalUrl(officialUrl);
}
