import {
  FACT_GROUP_LABELS,
  FACT_GROUP_ORDER,
  factKeysForCountry,
  getFactKey,
  type FactKeyDefinition,
} from "@/lib/domain/fact-keys";
import type { VerificationStatus } from "@/lib/domain/verification";

/** One current admission fact, flattened for display. */
export type FactView = {
  fieldKey: string;
  displayValue: string | null;
  status: VerificationStatus;
  note: string | null;
  evidenceQuote: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  verifiedAt: string | null;
  retrievedAt: string | null;
};

export type FactRow = {
  definition: FactKeyDefinition;
  /** Value for the current (upcoming) cycle; null = never checked. */
  current: FactView | null;
  /** Value from the previous cycle, shown for reference only. */
  previous: FactView | null;
};

export type FactSection = { id: string; label: string; rows: FactRow[] };

/**
 * Lay out every fact key that applies to the programme's country, grouped for
 * display, pairing the current-cycle value with last cycle's. Keys that are
 * applicable but have no value still appear, so gaps are visible ("Not checked yet").
 * Stored facts with unknown keys are kept in an "Other details" section rather than dropped.
 */
export function buildFactSections(
  countryIso: string,
  current: FactView[],
  previous: FactView[],
): FactSection[] {
  const currentByKey = new Map(current.map((f) => [f.fieldKey, f]));
  const previousByKey = new Map(previous.map((f) => [f.fieldKey, f]));

  const sections: FactSection[] = FACT_GROUP_ORDER.map((group) => ({
    id: group,
    label: FACT_GROUP_LABELS[group],
    rows: factKeysForCountry(countryIso)
      .filter((d) => d.group === group)
      .map((definition) => ({
        definition,
        current: currentByKey.get(definition.key) ?? null,
        previous: previousByKey.get(definition.key) ?? null,
      })),
  }));

  const unknownKeys = [...new Set([...currentByKey.keys(), ...previousByKey.keys()])].filter(
    (key) => !getFactKey(key),
  );
  if (unknownKeys.length > 0) {
    sections.push({
      id: "other",
      label: "Other details",
      rows: unknownKeys.sort().map((key) => ({
        definition: { key, label: humanizeKey(key), group: "process", description: "" },
        current: currentByKey.get(key) ?? null,
        previous: previousByKey.get(key) ?? null,
      })),
    });
  }

  return sections.filter((s) => s.rows.length > 0);
}

/** True once at least one current-cycle date has been confirmed from an official source. */
export function hasConfirmedDates(current: FactView[]): boolean {
  return current.some((f) => f.status === "CONFIRMED" && getFactKey(f.fieldKey)?.group === "deadlines");
}

export function humanizeKey(key: string): string {
  const words = key.split("_").filter(Boolean);
  if (words.length === 0) return key;
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "8 Dec 2026", or null for a missing/invalid timestamp. */
export function formatDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dateFormat.format(date);
}
