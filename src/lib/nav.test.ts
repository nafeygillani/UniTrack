import { describe, expect, it } from "vitest";
import { isActivePath } from "./nav";

describe("isActivePath", () => {
  it("matches the dashboard only on the root path", () => {
    expect(isActivePath("/", "/")).toBe(true);
    expect(isActivePath("/explore", "/")).toBe(false);
  });

  it("matches nested routes but not prefixes of other words", () => {
    expect(isActivePath("/tracker/abc", "/tracker")).toBe(true);
    expect(isActivePath("/trackers", "/tracker")).toBe(false);
  });
});
