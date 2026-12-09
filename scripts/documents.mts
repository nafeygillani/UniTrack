/**
 * Document extraction, run locally (the same code the Trigger.dev task runs).
 *   npm run documents -- --sample [--ocr]   extract from a made-up transcript PDF (no database)
 *   npm run documents -- --extract <id>      (re)read an uploaded document and store its draft
 */
import { createDeepseekChat } from "../src/lib/ai/deepseek";
import { createDeepseekOcr } from "../src/lib/ai/deepseek-ocr";
import { extractDocumentDraft } from "../src/lib/documents/extract";
import { runExtraction } from "../src/lib/documents/extract-job";
import { documentText } from "../src/lib/documents/text";
import { createServiceClient } from "../src/lib/research/service-client";

const args = process.argv.slice(2);
const apiKey = process.env.DEEPSEEK_API_KEY;
if (!apiKey) throw new Error("DEEPSEEK_API_KEY is not set in .env.local");
const chat = createDeepseekChat(apiKey);
const ocr = createDeepseekOcr(apiKey);

/** A one-page PDF with the given lines in Helvetica (fictional sample data). */
function samplePdf(lines: string[]): Uint8Array {
  const escape = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = `BT /F1 10 Tf 50 800 Td 14 TL ${lines.map((l) => `(${escape(l)}) '`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const SAMPLE = [
  "NORTHFIELD INSTITUTE OF TECHNOLOGY, LAHORE, PAKISTAN",
  "OFFICIAL TRANSCRIPT (SAMPLE - FICTIONAL DATA)",
  "Student: Sara Example        Registration No: NIT-2021-0042",
  "Programme: Bachelor of Science in Computer Science (4 Years)",
  "Semester 1 (Fall 2021)",
  "CS-101  Programming Fundamentals            4   A    4.00",
  "MT-101  Calculus and Analytic Geometry      3   B+   3.33",
  "EN-101  Functional English                  3   A-   3.67",
  "Semester 2 (Spring 2022)",
  "CS-102  Object Oriented Programming         4   A    4.00",
  "MT-102  Linear Algebra                      3   B    3.00",
  "ST-201  Probability and Statistics          3   A    4.00",
  "Semester 8 (Spring 2025)",
  "CS-491  Machine Learning                    3   A    4.00",
  "CS-499  Final Year Project                  6   A    4.00",
  "Total Credit Hours Earned: 136",
  "CGPA: 3.21 / 4.00",
  "Degree conferred: 30 June 2025",
];

if (args.includes("--sample")) {
  const pdf = samplePdf(SAMPLE);
  const forceOcr = args.includes("--ocr");
  const text = forceOcr
    ? await ocr(pdf, "sample.pdf", "application/pdf").then(({ pages }) => ({ text: pages.join("\n\n"), method: "OCR" as const, pageCount: pages.length }))
    : await documentText(pdf, "sample.pdf", "application/pdf", ocr);
  console.log(`Read by ${text.method}, ${text.pageCount} page(s), ${text.text.length} chars`);
  if (forceOcr) console.log(text.text.slice(0, 600));
  const started = Date.now();
  const draft = await extractDocumentDraft({ kind: "TRANSCRIPT", ...text }, chat);
  console.log(`Extraction took ${Math.round((Date.now() - started) / 1000)} s`);
  console.log("Holder:", draft.holderName);
  for (const [field, v] of Object.entries(draft.profile)) console.log(`  ${field}: ${v?.value} ${v?.verified ? "✓" : "✗ NOT VERIFIED"}  (${v?.quote})`);
  for (const c of draft.courses) console.log(`  course ${c.code} | ${c.name} | ${c.credits} | ${c.grade} | ${c.category} ${c.found ? "" : "(not found!)"}`);
  console.log("Notes:", draft.notes);
} else if (args[0] === "--extract" && args[1]) {
  console.log(await runExtraction({ db: createServiceClient(), chat, ocr, log: console.log }, args[1]));
} else {
  console.error("Choose: --sample [--ocr] or --extract <document id>");
  process.exit(1);
}
