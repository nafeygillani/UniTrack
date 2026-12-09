import { describe, expect, it } from "vitest";
import { cleanText, contentHash, normalizeHtml, toAbsoluteUrl } from "./normalize";

const PAGE = `<!doctype html><html><head><title> MSc Computer Science </title>
<style>.x{color:red}</style><script>var tracking = 1;</script></head>
<body>
  <header><nav><a href="/home">Home</a></nav></header>
  <main>
    <h1>Application</h1>
    <p>Applications for the <strong>winter semester 2027/28</strong> are open
       until&nbsp;15 January 2027.</p>
    <table><tr><th>Applicants</th><th>Deadline</th></tr>
      <tr><td>Non-EU</td><td>15 January</td></tr></table>
    <a href="call-2027.pdf">Admission call 2027/28 (PDF)</a>
    <a href="mailto:office@example.edu">Mail us</a>
    <a href="#top">Top</a>
  </main>
  <footer>Imprint · Privacy</footer>
</body></html>`;

describe("normalizeHtml", () => {
  const page = normalizeHtml(PAGE, "https://www.example.edu/msc/cs/");

  it("keeps the title and main text, drops scripts, nav and footer", () => {
    expect(page.title).toBe("MSc Computer Science");
    expect(page.text).toContain("Applications for the winter semester 2027/28 are open until 15 January 2027.");
    expect(page.text).not.toContain("tracking");
    expect(page.text).not.toContain("Imprint");
    expect(page.text).not.toContain("Home");
  });

  it("keeps table rows on one line", () => {
    expect(page.text).toContain("Non-EU | 15 January");
  });

  it("collects absolute http links only", () => {
    expect(page.links.map((l) => l.url)).toEqual([
      "https://www.example.edu/home",
      "https://www.example.edu/msc/cs/call-2027.pdf",
      "https://www.example.edu/msc/cs/",
    ]);
    expect(page.links[1].text).toBe("Admission call 2027/28 (PDF)");
  });
});

describe("helpers", () => {
  it("cleanText trims lines and removes blanks", () => {
    expect(cleanText("  a   b \n\n\t c  d\n")).toBe("a b\nc d");
  });

  it("toAbsoluteUrl rejects non-web links", () => {
    expect(toAbsoluteUrl("javascript:void(0)", "https://a.de/")).toBeNull();
    expect(toAbsoluteUrl("../x?y=1#z", "https://a.de/p/q/")).toBe("https://a.de/p/x?y=1");
  });

  it("contentHash is stable and sensitive to changes", () => {
    expect(contentHash("abc")).toBe(contentHash("abc"));
    expect(contentHash("abc")).not.toBe(contentHash("abd"));
  });
});
