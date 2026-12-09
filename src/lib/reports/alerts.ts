/**
 * Which changes alert a user (in-app notification + email), and when to remind
 * them of deadlines. Every change still appears in the daily report; these
 * rules only decide what interrupts the user. Pure, unit-tested.
 */
import type { VerificationStatus } from "../domain/verification";
import { fieldLabel, type UpcomingDate } from "./content";
import { dateKeys } from "./dates";

/** A date appearing, changing or being confirmed in these fields alerts. */
export const ALERT_DATE_FIELDS = [
  "application_open",
  "application_deadline_non_eu",
  "universitaly_preenrolment_deadline",
  "visa_application_deadline",
  "results_date",
] as const;

/** A known value changing in these fields alerts; their first appearance does not. */
export const ALERT_REQUIREMENT_FIELDS = ["gpa_requirement", "english_requirement", "application_fee", "tuition_fee", "places_non_eu"] as const;

/** Deadlines that get reminders, and how many days before. */
export const REMINDER_FIELDS = ["application_deadline_non_eu", "universitaly_preenrolment_deadline", "visa_application_deadline"] as const;
export const REMINDER_DAYS = [30, 7, 1] as const;

const FOUND_ON_PAGE: readonly VerificationStatus[] = ["CONFIRMED", "ESTIMATED"];
const includes = (list: readonly string[], value: string) => list.includes(value);

export type AlertChangeInput = {
  id: string;
  fieldKey: string;
  /** Only changes to the intake being applied for alert. */
  isCurrentCycle: boolean;
  previousValue: string | null;
  newValue: string | null;
  previousStatus: VerificationStatus | null;
  newStatus: VerificationStatus | null;
  /** Deciding dates (YYYY-MM-DD) of the old and new fact, when they have one. */
  previousDate: string | null;
  newDate: string | null;
  significant: boolean;
};

export type AlertKind = "date_published" | "date_changed" | "date_confirmed" | "requirement_changed";

export function classifyChange(change: AlertChangeInput): AlertKind | null {
  if (!change.isCurrentCycle || !change.significant || !change.newValue) return null;
  if (!change.newStatus || !FOUND_ON_PAGE.includes(change.newStatus)) return null;
  const hadValue = !!change.previousValue && !!change.previousStatus && FOUND_ON_PAGE.includes(change.previousStatus);

  if (includes(ALERT_DATE_FIELDS, change.fieldKey)) {
    // "Pre-enrolment is required (deadline in the call)" is not a date to act on.
    if (!change.newDate && dateKeys(change.newValue).size === 0) return null;
    // Nothing known before, or only a guess / "to be announced": the date is now published.
    if (!hadValue) return "date_published";
    if (change.previousDate && change.newDate && change.previousDate === change.newDate) {
      // Same date: only the step from estimated to confirmed is news; rewordings are not.
      return change.previousStatus === "ESTIMATED" && change.newStatus === "CONFIRMED" ? "date_confirmed" : null;
    }
    return "date_changed";
  }

  if (includes(ALERT_REQUIREMENT_FIELDS, change.fieldKey)) {
    return hadValue && change.previousValue !== change.newValue ? "requirement_changed" : null;
  }
  return null;
}

export type NotificationText = { title: string; body: string };

const STATUS_WORD: Partial<Record<VerificationStatus, string>> = { CONFIRMED: "confirmed", ESTIMATED: "estimated" };

export function changeNotificationText(
  kind: AlertKind,
  change: Pick<AlertChangeInput, "fieldKey" | "previousValue" | "newValue" | "newStatus">,
  programme: { name: string; universityName: string; academicYear: string },
): NotificationText {
  const label = fieldLabel(change.fieldKey);
  const where = `${programme.universityName} – ${programme.name}, ${programme.academicYear}`;
  const status = change.newStatus ? STATUS_WORD[change.newStatus] : undefined;
  const now = `${change.newValue}${status ? ` (${status})` : ""}`;
  switch (kind) {
    case "date_published":
      return { title: `New date: ${label}`, body: `${where}: ${now}` };
    case "date_confirmed":
      return { title: `${label} confirmed`, body: `${where}: ${change.newValue}` };
    case "date_changed":
    case "requirement_changed":
      return { title: `${label} changed`, body: `${where}: now ${now}; was ${change.previousValue}` };
  }
}

export type DueReminder = { item: UpcomingDate; daysBefore: (typeof REMINDER_DAYS)[number]; dedupeKey: string };

/**
 * Reminders due today for upcoming dates of tracked programmes. A reminder is
 * due once the date is within its window (e.g. 30 days) and before the next
 * smaller one, so a missed daily run or a newly tracked programme still gets
 * the right reminder; the dedupe key (which includes the date, so a moved
 * deadline is reminded again) makes sure it is sent only once.
 */
export function dueReminders(upcoming: UpcomingDate[]): DueReminder[] {
  const due: DueReminder[] = [];
  for (const item of upcoming) {
    if (!includes(REMINDER_FIELDS, item.fieldKey) || item.daysLeft < 0) continue;
    const daysBefore = [...REMINDER_DAYS].sort((a, b) => a - b).find((days) => item.daysLeft <= days);
    if (daysBefore === undefined) continue;
    due.push({ item, daysBefore, dedupeKey: `deadline:${item.programmeId}:${item.fieldKey}:${item.date}:${daysBefore}` });
  }
  return due;
}

export function reminderNotificationText(item: UpcomingDate): NotificationText {
  const when = item.daysLeft === 0 ? "today" : item.daysLeft === 1 ? "tomorrow" : `in ${item.daysLeft} days`;
  const date = new Date(`${item.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return {
    title: `${item.label} ${when}`,
    body: `${item.universityName} – ${item.programmeName}: ${date}${item.status === "ESTIMATED" ? " (estimated from a recurring rule)" : ""}`,
  };
}
