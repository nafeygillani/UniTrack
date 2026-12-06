import { describe, expect, it } from "vitest";
import { isPublicPath, safeNextPath } from "./routes";

describe("isPublicPath", () => {
  it("allows the login page and auth callbacks", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
  });

  it("protects app pages and look-alike paths", () => {
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/tracker")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
    expect(isPublicPath("/auth")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps internal paths", () => {
    expect(safeNextPath("/tracker?x=1")).toBe("/tracker?x=1");
  });

  it("rejects external or protocol-relative targets", () => {
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});
