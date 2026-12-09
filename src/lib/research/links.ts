import type { PageLink } from "./normalize";

/** Words that make a link likely to lead to admission facts (EN / DE / IT). */
const KEYWORDS = [
  "admission",
  "apply",
  "application",
  "deadline",
  "call",
  "bando",
  "bandi",
  "ammission",
  "iscrizion",
  "immatricola",
  "candidatur",
  "scadenz",
  "requirement",
  "requisit",
  "bewerbung",
  "zulassung",
  "frist",
  "voraussetzung",
  "uni-assist",
  "international",
  "tuition",
  "fee",
  "visa",
  "pre-enrol",
  "preiscrizion",
  "universitaly",
  "enrol",
];

const SKIP_EXTENSIONS = /\.(jpe?g|png|gif|svg|webp|zip|rar|mp4|mp3|ics|xlsx?|pptx?|docx?)(\?|$)/i;
const MAX_CANDIDATES = 40;

/** The registrable part of a host, e.g. "www.uni-bonn.de" → "uni-bonn.de", "x.ox.ac.uk" → "ox.ac.uk". */
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const [secondLast, last] = labels.slice(-2);
  const twoPartSuffix = last.length === 2 && ["co", "ac", "gov", "edu", "org", "com", "net"].includes(secondLast);
  return labels.slice(twoPartSuffix ? -3 : -2).join(".");
}

export function isSameSite(url: string, siteUrls: string[]): boolean {
  try {
    const domain = registrableDomain(new URL(url).hostname);
    return siteUrls.some((site) => {
      try {
        return registrableDomain(new URL(site).hostname) === domain;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

function keywordScore(link: PageLink): number {
  const haystack = `${link.text} ${decodeURIComponentSafe(link.url)}`.toLowerCase();
  return KEYWORDS.reduce((score, word) => (haystack.includes(word) ? score + 1 : score), 0);
}

/**
 * Same-site links that look admissions-related and are not sources yet,
 * best first. The model then picks the few worth checking.
 */
export function candidateLinks(links: PageLink[], siteUrls: string[], existingUrls: string[]): PageLink[] {
  const existing = new Set(existingUrls.map(canonicalUrl));
  return links
    .filter((link) => !SKIP_EXTENSIONS.test(link.url))
    .filter((link) => !existing.has(canonicalUrl(link.url)))
    .filter((link) => isSameSite(link.url, siteUrls))
    .map((link) => ({ link, score: keywordScore(link) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES)
    .map(({ link }) => link);
}

/** Compares URLs ignoring a trailing slash, "www." and http vs https. */
export function canonicalUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${host}${path}${parsed.search}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
