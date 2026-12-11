import { describe, expect, it } from "vitest";
import { clientIp, describeUserAgent, signInMethod } from "./client-info";

const token = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;

describe("clientIp", () => {
  it("prefers x-real-ip, then the first x-forwarded-for entry", () => {
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
  });

  it("returns null when the host forwards nothing", () => {
    expect(clientIp(new Headers())).toBeNull();
  });
});

describe("describeUserAgent", () => {
  it("names common browsers and devices", () => {
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0")).toBe("Edge on Windows");
    expect(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(describeUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36")).toBe("Samsung Internet on Android");
    expect(describeUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:132.0) Gecko/20100101 Firefox/132.0")).toBe("Firefox on Mac");
  });

  it("returns null for empty or unrecognised agents", () => {
    expect(describeUserAgent(null)).toBeNull();
    expect(describeUserAgent("node")).toBeNull();
  });
});

describe("signInMethod", () => {
  it("reads the method from the token's amr claim", () => {
    expect(signInMethod(token({ amr: [{ method: "oauth", timestamp: 1 }] }))).toBe("google");
    expect(signInMethod(token({ amr: [{ method: "otp", timestamp: 1 }] }))).toBe("email");
  });

  it("returns null for missing or malformed tokens", () => {
    expect(signInMethod(null)).toBeNull();
    expect(signInMethod("not-a-token")).toBeNull();
    expect(signInMethod(token({}))).toBeNull();
  });
});
