import { describe, expect, it } from "vitest";
import type { Ocr } from "../ai/deepseek-ocr";
import { documentText } from "./text";

const full = (label: string) => `${label} `.repeat(200) + "Semester courses and credit hours listed here";

describe("documentText OCR retry", () => {
  it("re-reads when a page comes back empty and keeps the better page", async () => {
    let calls = 0;
    const ocr: Ocr = async () => {
      calls++;
      return calls === 1 ? { pages: [full("one"), "", full("three")] } : { pages: [" ", full("two"), "x"] };
    };
    const result = await documentText(new Uint8Array([1, 2, 3]), "t.jpg", "image/jpeg", ocr);
    expect(calls).toBe(2);
    expect(result.method).toBe("OCR");
    expect(result.text).toContain("one one");
    expect(result.text).toContain("two two");
    expect(result.text).toContain("three three");
  });

  it("reads once when every page has text", async () => {
    let calls = 0;
    const ocr: Ocr = async () => {
      calls++;
      return { pages: [full("a"), full("b")] };
    };
    await documentText(new Uint8Array([1]), "t.jpg", "image/jpeg", ocr);
    expect(calls).toBe(1);
  });
});
