/**
 * Finds date mentions in free text, so generated or extracted text can be
 * compared with known dates whatever way it writes them.
 */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";
const YEAR = "((?:19|20)\\d{2})";

const pad = (n: number) => String(n).padStart(2, "0");
const monthIndex = (name: string) => MONTHS.findIndex((m) => m.startsWith(name.toLowerCase().replace(".", "").slice(0, 3))) + 1;

/**
 * Every date-like mention in a text, as comparable keys: a full date gives
 * "Y-M-D", "M-D" and "Y-M"; "15 January" gives "M-D"; "January 2027" gives "Y-M".
 */
export function dateKeys(text: string): Set<string> {
  const keys = new Set<string>();
  const full = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    keys.add(`${y}-${pad(m)}-${pad(d)}`).add(`${pad(m)}-${pad(d)}`).add(`${y}-${pad(m)}`);
  };
  const lower = text.toLowerCase();
  for (const m of lower.matchAll(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/g)) full(+m[1], +m[2], +m[3]);
  for (const m of lower.matchAll(new RegExp(`\\b${DAY}\\s+(?:of\\s+)?${MONTH},?\\s+${YEAR}\\b`, "g"))) full(+m[3], monthIndex(m[2]), +m[1]);
  for (const m of lower.matchAll(new RegExp(`\\b${MONTH}\\s+${DAY},?\\s+${YEAR}\\b`, "g"))) full(+m[3], monthIndex(m[1]), +m[2]);
  // Partial forms (only where they are not part of a full date found above).
  for (const m of lower.matchAll(new RegExp(`\\b${DAY}\\s+(?:of\\s+)?${MONTH}(?!,?\\s+(?:19|20)\\d{2})\\b`, "g"))) {
    const month = monthIndex(m[2]);
    if (month && +m[1] >= 1 && +m[1] <= 31) keys.add(`${pad(month)}-${pad(+m[1])}`);
  }
  for (const m of lower.matchAll(new RegExp(`(?<!\\d\\s)\\b${MONTH}\\s+${YEAR}\\b`, "g"))) {
    const month = monthIndex(m[1]);
    if (month) keys.add(`${m[2]}-${pad(month)}`);
  }
  return keys;
}
