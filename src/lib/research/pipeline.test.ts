import { describe, expect, it } from "vitest";
import { statusFor } from "./pipeline";

const PAGE =
  "Application deadline for the winter semester 2027/28: 15 January 2027.\nEvery year, applications close on 15 July.\nThe application period for 2027/28 will be announced in March.";

describe("statusFor", () => {
  it("confirms a fact whose quote is on the page and whose year is stated", () => {
    expect(statusFor({ quote: "winter semester 2027/28: 15 January 2027", year_stated: true }, PAGE)).toBe("CONFIRMED");
  });

  it("marks a recurring rule without a year as estimated", () => {
    expect(statusFor({ quote: "Every year, applications close on 15 July.", year_stated: false }, PAGE)).toBe("ESTIMATED");
  });

  it("marks a quoted \"to be announced\" as unannounced, but only with the quote on the page", () => {
    expect(statusFor({ quote: "The application period for 2027/28 will be announced in March.", year_stated: true, unannounced: true }, PAGE)).toBe(
      "UNANNOUNCED",
    );
    expect(statusFor({ quote: "Dates will follow.", year_stated: true, unannounced: true }, PAGE)).toBe("UNVERIFIED");
  });

  it("treats a \"To be announced\" value as unannounced even without the flag", () => {
    const quote = "The application period for 2027/28 will be announced in March.";
    expect(statusFor({ quote, year_stated: true, value: "To be announced (expected in March)" }, PAGE)).toBe("UNANNOUNCED");
    expect(statusFor({ quote, year_stated: false, value: "Announced in March each year" }, PAGE)).toBe("ESTIMATED");
  });

  it("leaves a fact unverified when its quote is not on the page", () => {
    expect(statusFor({ quote: "Applications close on 1 March 2027.", year_stated: true }, PAGE)).toBe("UNVERIFIED");
    expect(statusFor({ quote: null, year_stated: true }, PAGE)).toBe("UNVERIFIED");
  });
});
