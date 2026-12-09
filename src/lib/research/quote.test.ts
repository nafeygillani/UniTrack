import { describe, expect, it } from "vitest";
import { quoteAppearsIn } from "./quote";

const PAGE = `Admission call 2027/28
Non-EU applicants | 1st call: 15 November 2026 – 12 January 2027
The application fee is **€ 50** and cannot be refunded.
Students must hold a “Bachelor’s degree” in Computer Science.`;

describe("quoteAppearsIn", () => {
  it("matches verbatim text", () => {
    expect(quoteAppearsIn("The application fee is € 50", PAGE)).toBe(true);
  });

  it("ignores case, whitespace, table pipes, Markdown and typographic punctuation", () => {
    expect(quoteAppearsIn("non-eu applicants  1st call: 15 november 2026 - 12 january 2027", PAGE)).toBe(true);
    expect(quoteAppearsIn('must hold a "Bachelor\'s degree"', PAGE)).toBe(true);
  });

  it("rejects text that is not on the page", () => {
    expect(quoteAppearsIn("The application fee is € 60", PAGE)).toBe(false);
    expect(quoteAppearsIn("deadline 1 March 2027", PAGE)).toBe(false);
  });

  it("rejects empty or very short quotes", () => {
    expect(quoteAppearsIn("", PAGE)).toBe(false);
    expect(quoteAppearsIn(null, PAGE)).toBe(false);
    expect(quoteAppearsIn("2027", PAGE)).toBe(false);
  });

  it("accepts '...'-joined parts only when every part is on the page", () => {
    expect(quoteAppearsIn("Admission call 2027/28 ... The application fee is € 50", PAGE)).toBe(true);
    expect(quoteAppearsIn("Admission call 2027/28 ... The fee is waived for everyone", PAGE)).toBe(false);
  });
});
