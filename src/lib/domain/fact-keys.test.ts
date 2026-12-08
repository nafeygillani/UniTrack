import { describe, expect, it } from "vitest";
import {
  FACT_GROUP_ORDER,
  FACT_KEYS,
  HEADLINE_FACT_KEY,
  factKeysForCountry,
  getFactKey,
  isFactKey,
} from "./fact-keys";

describe("fact keys", () => {
  it("are unique and snake_case", () => {
    const keys = FACT_KEYS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });

  it("all belong to a displayed group", () => {
    for (const d of FACT_KEYS) expect(FACT_GROUP_ORDER).toContain(d.group);
  });

  it("scope country-specific keys", () => {
    const de = factKeysForCountry("de").map((d) => d.key);
    const it_ = factKeysForCountry("IT").map((d) => d.key);
    expect(de).toContain("uni_assist_vpd");
    expect(de).not.toContain("universitaly_preenrolment_deadline");
    expect(it_).toContain("universitaly_preenrolment_deadline");
    expect(it_).not.toContain("uni_assist_vpd");
    expect(de).toContain("application_deadline_non_eu");
  });

  it("look up by key", () => {
    expect(isFactKey(HEADLINE_FACT_KEY)).toBe(true);
    expect(getFactKey("tuition_fee")?.group).toBe("costs");
    expect(isFactKey("nonsense")).toBe(false);
  });
});
