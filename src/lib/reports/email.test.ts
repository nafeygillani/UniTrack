import { describe, expect, it } from "vitest";
import { composeDigest, emailConfigFromEnv, redactEmails } from "./email";

const items = [
  { kind: "CHANGE" as const, title: "Deadline (non-EU applicants) changed", body: "Bonn – AI, 2027/28: now 15 January 2027; was 31 January 2027", href: "/explore/de/bonn/ai" },
  { kind: "DEADLINE" as const, title: "Deadline (non-EU applicants) in 7 days", body: "Bologna – AI: 12 January 2027", href: "/explore/it/unibo/ai" },
  { kind: "REPORT" as const, title: "Daily report: 3 changes in your programmes", body: null, href: "/reports/r1" },
];

describe("composeDigest", () => {
  it("summarises the counts in the subject", () => {
    expect(composeDigest(items, "https://unitrack.example").subject).toBe("UniTrack: 1 deadline reminder, 1 change");
    expect(composeDigest([items[2]], "https://unitrack.example").subject).toBe("UniTrack: your daily report");
  });

  it("lists deadlines first, with absolute links", () => {
    const { html, text } = composeDigest(items, "https://unitrack.example");
    expect(html.indexOf("Deadlines coming up")).toBeLessThan(html.indexOf("Changes on official pages"));
    expect(html).toContain('href="https://unitrack.example/explore/it/unibo/ai"');
    expect(text).toContain("- Deadline (non-EU applicants) in 7 days\n  Bologna – AI: 12 January 2027\n  https://unitrack.example/explore/it/unibo/ai");
    expect(text).toContain("Turn these emails off: https://unitrack.example/settings");
  });

  it("escapes text taken from web pages", () => {
    const { html } = composeDigest([{ kind: "CHANGE", title: "Fee <script>", body: 'a "b" & c', href: null }], "https://u.example");
    expect(html).toContain("Fee &lt;script&gt;");
    expect(html).toContain("a &quot;b&quot; &amp; c");
    expect(html).not.toContain("<script>");
  });
});

describe("emailConfigFromEnv", () => {
  it("is off without an API key, with defaults otherwise", () => {
    expect(emailConfigFromEnv({})).toBeNull();
    expect(emailConfigFromEnv({ RESEND_API_KEY: "k" })).toEqual({ apiKey: "k", from: "UniTrack <onboarding@resend.dev>", appUrl: "http://localhost:3000" });
  });
});

describe("redactEmails", () => {
  it("removes addresses from provider errors", () => {
    expect(redactEmails("Resend HTTP 403: You can only send testing emails to your own email address (someone.x@example.com). Verify a domain at resend.com/domains")).toBe(
      "Resend HTTP 403: You can only send testing emails to your own email address ([email]). Verify a domain at resend.com/domains",
    );
  });
});
