import { describe, expect, it } from "vitest";
import { coursesEcts, estimateEcts } from "./ects";

describe("estimateEcts", () => {
  it("spreads 60 ECTS per year over the degree's credit hours", () => {
    const e = estimateEcts(4, 136)!;
    expect(e.totalEcts).toBe(240);
    expect(e.perCreditHour).toBe(1.76);
    expect(coursesEcts(3, e)).toBe(5.3);
    expect(coursesEcts(136, e)).toBe(240);
  });

  it("refuses to estimate without inputs or with implausible ones", () => {
    expect(estimateEcts(null, 136)).toBeNull();
    expect(estimateEcts(4, null)).toBeNull();
    expect(estimateEcts(4, 30)).toBeNull(); // 7.5 per year: probably not credit hours
    expect(estimateEcts(4, 480)).toBeNull(); // 120 per year
  });
});
