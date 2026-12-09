import { describe, expect, it } from "vitest";
import { candidateLinks, canonicalUrl, isSameSite, registrableDomain } from "./links";

describe("registrableDomain", () => {
  it("handles normal and two-part suffixes", () => {
    expect(registrableDomain("www.uni-bonn.de")).toBe("uni-bonn.de");
    expect(registrableDomain("corsi.unibo.it")).toBe("unibo.it");
    expect(registrableDomain("www.ox.ac.uk")).toBe("ox.ac.uk");
  });
});

describe("isSameSite", () => {
  it("compares registrable domains", () => {
    expect(isSameSite("https://apply.polimi.it/x", ["https://www.polimi.it"])).toBe(true);
    expect(isSameSite("https://www.uni-assist.de/", ["https://www.uni-bonn.de"])).toBe(false);
  });
});

describe("candidateLinks", () => {
  const links = [
    { url: "https://www.unibo.it/en/study/admission-call-2027.pdf", text: "Call for applications" },
    { url: "https://www.unibo.it/en/news", text: "News" },
    { url: "https://www.unibo.it/en/study/fees", text: "Tuition fees" },
    { url: "https://www.universitaly.it/", text: "Universitaly pre-enrolment" },
    { url: "https://www.unibo.it/logo.png", text: "Admission" },
    { url: "https://www.unibo.it/en/already-known/", text: "Admission requirements" },
  ];

  it("keeps same-site, admissions-related, new links, best match first", () => {
    const result = candidateLinks(links, ["https://www.unibo.it"], ["https://unibo.it/en/already-known"]);
    expect(result.map((l) => l.url)).toEqual([
      "https://www.unibo.it/en/study/admission-call-2027.pdf",
      "https://www.unibo.it/en/study/fees",
    ]);
  });
});

describe("canonicalUrl", () => {
  it("ignores www, protocol, trailing slash and hash", () => {
    expect(canonicalUrl("https://www.a.de/x/#top")).toBe(canonicalUrl("http://a.de/x"));
  });
});
