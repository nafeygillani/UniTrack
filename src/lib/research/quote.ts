/**
 * Evidence-quote check: a fact may only become CONFIRMED when the quote the
 * model gives really appears in the page text we fetched. Matching is
 * insensitive to case, whitespace, typographic quotes/dashes and Markdown
 * formatting, because models and page converters both reformat those.
 */

const MIN_QUOTE_LENGTH = 8;

export function normalizeForMatch(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/…/g, "...")
    // Markdown emphasis, table pipes and link brackets the fetcher may add.
    .replace(/[*_|#>\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteAppearsIn(quote: string | null | undefined, pageText: string): boolean {
  if (!quote) return false;
  const needle = normalizeForMatch(quote);
  if (needle.length < MIN_QUOTE_LENGTH) return false;
  const haystack = normalizeForMatch(pageText);
  if (haystack.includes(needle)) return true;
  // Models sometimes join two nearby sentences with "..." — accept it only if every part is on the page.
  const parts = needle
    .split(/\s*\.\.\.\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return (
    parts.length > 1 &&
    parts.every((part) => part.length >= MIN_QUOTE_LENGTH && haystack.includes(part))
  );
}
