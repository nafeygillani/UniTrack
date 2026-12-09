import { describe, expect, it } from "vitest";
import { classifyChange, changeNotificationText, dueReminders, reminderNotificationText, type AlertChangeInput } from "./alerts";
import type { UpcomingDate } from "./content";

const change = (over: Partial<AlertChangeInput>): AlertChangeInput => ({
  id: "c1",
  fieldKey: "application_deadline_non_eu",
  isCurrentCycle: true,
  previousValue: "31 January 2027",
  newValue: "15 January 2027",
  previousStatus: "CONFIRMED",
  newStatus: "CONFIRMED",
  previousDate: "2027-01-31",
  newDate: "2027-01-15",
  significant: true,
  ...over,
});

describe("classifyChange", () => {
  it("alerts when a deadline moves", () => {
    expect(classifyChange(change({}))).toBe("date_changed");
  });

  it("alerts when a date is published for the first time, or replaces a guess or 'to be announced'", () => {
    expect(classifyChange(change({ previousValue: null, previousStatus: null, previousDate: null }))).toBe("date_published");
    expect(classifyChange(change({ previousValue: "To be announced", previousStatus: "UNANNOUNCED", previousDate: null }))).toBe("date_published");
    expect(classifyChange(change({ previousStatus: "UNVERIFIED" }))).toBe("date_published");
  });

  it("does not alert for a date field whose new value names no date", () => {
    const noDate = { fieldKey: "universitaly_preenrolment_deadline", previousValue: null, previousStatus: null, previousDate: null, newDate: null };
    expect(classifyChange(change({ ...noDate, newValue: "Pre-enrolment on Universitaly is required (deadline in the official call)" }))).toBeNull();
    expect(classifyChange(change({ ...noDate, newValue: "By 15 July 2027" }))).toBe("date_published");
  });

  it("alerts when an estimated date is confirmed, but not when the same date is reworded", () => {
    expect(classifyChange(change({ previousStatus: "ESTIMATED", previousDate: "2027-01-15" }))).toBe("date_confirmed");
    expect(classifyChange(change({ previousValue: "15 Jan 2027", previousDate: "2027-01-15" }))).toBeNull();
  });

  it("alerts when a known requirement changes, but not when it first appears", () => {
    const english = { fieldKey: "english_requirement", previousDate: null, newDate: null };
    expect(classifyChange(change({ ...english, previousValue: "IELTS 6.0", newValue: "IELTS 6.5" }))).toBe("requirement_changed");
    expect(classifyChange(change({ ...english, previousValue: null, previousStatus: null, newValue: "IELTS 6.5" }))).toBeNull();
  });

  it("ignores other fields, other cycles, minor changes and anything not found on the page", () => {
    expect(classifyChange(change({ fieldKey: "required_documents", previousDate: null, newDate: null }))).toBeNull();
    expect(classifyChange(change({ isCurrentCycle: false }))).toBeNull();
    expect(classifyChange(change({ significant: false }))).toBeNull();
    expect(classifyChange(change({ newStatus: "UNVERIFIED" }))).toBeNull();
    expect(classifyChange(change({ newStatus: "UNANNOUNCED", newValue: "To be announced", newDate: null }))).toBeNull();
  });
});

describe("changeNotificationText", () => {
  const programme = { name: "Artificial Intelligence", universityName: "University of Bonn", academicYear: "2027/28" };

  it("says what changed, where, and what it was", () => {
    expect(changeNotificationText("date_changed", change({}), programme)).toEqual({
      title: "Deadline (non-EU applicants) changed",
      body: "University of Bonn – Artificial Intelligence, 2027/28: now 15 January 2027 (confirmed); was 31 January 2027",
    });
  });

  it("marks an estimated value as estimated", () => {
    const text = changeNotificationText("date_published", change({ newStatus: "ESTIMATED", newValue: "1 March" }), programme);
    expect(text).toEqual({ title: "New date: Deadline (non-EU applicants)", body: "University of Bonn – Artificial Intelligence, 2027/28: 1 March (estimated)" });
  });
});

const upcoming = (daysLeft: number, over: Partial<UpcomingDate> = {}): UpcomingDate => ({
  programmeId: "p1",
  programmeName: "Artificial Intelligence",
  universityName: "University of Bonn",
  href: "/x",
  fieldKey: "application_deadline_non_eu",
  label: "Deadline (non-EU applicants)",
  date: "2027-01-15",
  status: "CONFIRMED",
  daysLeft,
  ...over,
});

describe("dueReminders", () => {
  it("picks the smallest window the date falls in", () => {
    const due = (days: number) => dueReminders([upcoming(days)]).map((r) => r.daysBefore);
    expect(due(45)).toEqual([]);
    expect(due(30)).toEqual([30]);
    expect(due(29)).toEqual([30]);
    expect(due(7)).toEqual([7]);
    expect(due(3)).toEqual([7]);
    expect(due(1)).toEqual([1]);
    expect(due(0)).toEqual([1]);
    expect(due(-1)).toEqual([]);
  });

  it("keys each reminder by programme, field, date and window, so it is sent once but again for a moved date", () => {
    const [a] = dueReminders([upcoming(29)]);
    const [b] = dueReminders([upcoming(28)]);
    const [moved] = dueReminders([upcoming(25, { date: "2027-01-12" })]);
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(moved.dedupeKey).not.toBe(a.dedupeKey);
  });

  it("only reminds of application, Universitaly and visa deadlines", () => {
    expect(dueReminders([upcoming(5, { fieldKey: "results_date" }), upcoming(5, { fieldKey: "visa_application_deadline" })]).map((r) => r.item.fieldKey)).toEqual([
      "visa_application_deadline",
    ]);
  });
});

describe("reminderNotificationText", () => {
  it("says when, and flags estimated dates", () => {
    expect(reminderNotificationText(upcoming(1))).toEqual({
      title: "Deadline (non-EU applicants) tomorrow",
      body: "University of Bonn – Artificial Intelligence: 15 January 2027",
    });
    expect(reminderNotificationText(upcoming(7, { status: "ESTIMATED" })).body).toContain("(estimated from a recurring rule)");
    expect(reminderNotificationText(upcoming(0)).title).toBe("Deadline (non-EU applicants) today");
  });
});
