import { describe, expect, it } from "vitest";
import {
  buildIdentifyPrompt,
  checkSubmittedUrl,
  intakeLabelFor,
  matchUniversity,
  parseIdentification,
  sameProgrammeName,
  siteDomain,
  slugify,
  uniqueSlug,
  universityWideSources,
  type KnownUniversity,
} from "./identify";

const known: KnownUniversity[] = [
  { slug: "bonn", name: "University of Bonn", shortName: "Uni Bonn", website: "https://www.uni-bonn.de", countryIso: "DE" },
  { slug: "unibo", name: "University of Bologna", shortName: "UniBo", website: "https://www.unibo.it", countryIso: "IT" },
  { slug: "polimi", name: "Politecnico di Milano", shortName: "PoliMi", website: "https://www.polimi.it", countryIso: "IT" },
];

const noHints = { matching_university_slug: null, university_name: null, university_short_name: null, university_website: null };

describe("siteDomain", () => {
  it("reduces hosts to the registrable domain", () => {
    expect(siteDomain("https://corsi.unibo.it/2cycle/ai")).toBe("unibo.it");
    expect(siteDomain("www.uni-bonn.de")).toBe("uni-bonn.de");
    expect(siteDomain("https://www.cs.ox.ac.uk/admissions")).toBe("ox.ac.uk");
  });
});

describe("matchUniversity", () => {
  it("matches by the page's domain first", () => {
    expect(matchUniversity("https://corsi.unibo.it/2cycle/artificial-intelligence", noHints, known)?.slug).toBe("unibo");
  });

  it("falls back to the model's pick when the page is on another domain", () => {
    const hints = { ...noHints, matching_university_slug: "bonn" };
    expect(matchUniversity("https://www.informatik.uni-bonn.example/ms", hints, known)?.slug).toBe("bonn");
  });

  it("ignores a model pick that is not in the catalogue, then matches by name", () => {
    const hints = { ...noHints, matching_university_slug: "made-up", university_name: "Politécnico di Milano" };
    expect(matchUniversity("https://elsewhere.example/p", hints, known)?.slug).toBe("polimi");
  });

  it("returns null for a university that is not in the catalogue", () => {
    const hints = { ...noHints, university_name: "Delft University of Technology", university_website: "https://www.tudelft.nl" };
    expect(matchUniversity("https://www.tudelft.nl/en/education/programmes/masters/cs", hints, known)).toBeNull();
  });
});

describe("parseIdentification", () => {
  it("normalises the answer and tolerates bad optional values", () => {
    const result = parseIdentification(
      JSON.stringify({
        is_programme_page: true,
        degree_level: "MASTER",
        country_iso: "nl",
        country_name: "Netherlands",
        university_name: "Delft University of Technology",
        university_website: "not a url",
        programme_name: "Computer Science",
        degree_type: "MASTER_2Y",
        language: "English",
        is_fully_english: true,
        ects_total: 120,
        fields: ["Computer Science"],
      }),
    );
    expect(result.country_iso).toBe("NL");
    expect(result.university_website).toBeNull();
    expect(result.degree_type).toBe("OTHER");
    expect(result.university_short_name).toBeNull();
  });

  it("rejects non-JSON answers", () => {
    expect(() => parseIdentification("Sure! Here it is")).toThrow(/not valid JSON/);
  });
});

describe("buildIdentifyPrompt", () => {
  it("lists known universities and cuts long pages", () => {
    const { user } = buildIdentifyPrompt({ url: "https://x.example", title: "T", text: "a".repeat(50_000), knownUniversities: known });
    expect(user).toContain("- bonn: University of Bonn (Uni Bonn), DE, https://www.uni-bonn.de");
    expect(user.length).toBeLessThan(32_000);
  });
});

describe("slugs and intake labels", () => {
  it("slugifies accented names", () => {
    expect(slugify("Università di Pisa")).toBe("universita-di-pisa");
    expect(slugify("Artificial Intelligence & Data Science")).toBe("artificial-intelligence-data-science");
  });

  it("finds the first free slug", () => {
    expect(uniqueSlug("ai", ["cs"])).toBe("ai");
    expect(uniqueSlug("ai", ["ai", "ai-2"])).toBe("ai-3");
  });

  it("follows the country's intake label", () => {
    expect(intakeLabelFor("2027/28", { intakeLabel: "Winter Semester 2026/27", academicYear: "2026/27" })).toBe("Winter Semester 2027/28");
    expect(intakeLabelFor("2027/28", null)).toBe("Academic Year 2027/28");
  });
});

describe("checkSubmittedUrl", () => {
  it("accepts public university pages and drops the fragment", () => {
    expect(checkSubmittedUrl(" https://www.unipi.it/en/ai#apply ")).toEqual({ ok: true, url: "https://www.unipi.it/en/ai" });
  });

  it.each(["ftp://unipi.it/x", "http://localhost:3000", "http://192.168.1.5/", "http://10.0.0.1", "http://[::1]/", "https://user:pw@unipi.it", "http://intranet/"])(
    "rejects %s",
    (url) => {
      expect(checkSubmittedUrl(url).ok).toBe(false);
    },
  );
});

describe("universityWideSources", () => {
  const src = (url: string, source_type = "ADMISSIONS_PAGE", is_active = true) => ({ url, source_type, label: null, origin: "SEED", is_active });

  it("keeps active non-programme pages that every programme shares", () => {
    const shared = universityWideSources([
      { sources: [src("https://u.example/p1", "PROGRAMME_PAGE"), src("https://u.example/deadlines"), src("https://u.example/call-p1", "ADMISSION_CALL")] },
      { sources: [src("https://u.example/p2", "PROGRAMME_PAGE"), src("https://u.example/deadlines")] },
    ]);
    expect(shared.map((s) => s.url)).toEqual(["https://u.example/deadlines"]);
  });

  it("can't tell with a single programme, and skips switched-off pages", () => {
    expect(universityWideSources([{ sources: [src("https://u.example/deadlines")] }])).toEqual([]);
    expect(
      universityWideSources([{ sources: [src("https://u.example/old", "FAQ", false)] }, { sources: [src("https://u.example/old", "FAQ", false)] }]),
    ).toEqual([]);
  });
});

describe("sameProgrammeName", () => {
  it("ignores degree words, case and accents", () => {
    expect(sameProgrammeName("Master of Science Computer Engineering", "Computer Engineering")).toBe(true);
    expect(sameProgrammeName("MSc in Artificial Intelligence", "Artificial intelligence")).toBe(true);
    expect(sameProgrammeName("Laurea Magistrale in Informatica", "Informatica")).toBe(true);
  });

  it("keeps different programmes apart", () => {
    expect(sameProgrammeName("Computer Engineering", "Computer Science")).toBe(false);
    expect(sameProgrammeName("Data Science", "Physics of Data")).toBe(false);
    expect(sameProgrammeName("Master", "MSc")).toBe(false);
  });
});
