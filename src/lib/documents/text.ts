import { extractText } from "unpdf";
import type { Ocr } from "../ai/deepseek-ocr";

export type DocumentText = { text: string; method: "PDF_TEXT" | "OCR"; pageCount: number };

/** A page with fewer letters than this is treated as a scan (no usable text layer). */
const MIN_LETTERS_PER_PAGE = 150;

export const letterCount = (text: string) => (text.match(/\p{L}/gu) ?? []).length;

/** Text of a PDF from its own text layer, or via OCR for scans and images. */
export async function documentText(file: Uint8Array, fileName: string, mimeType: string, ocr: Ocr): Promise<DocumentText> {
  if (mimeType === "application/pdf") {
    try {
      // unpdf may detach the buffer it is given: pass a copy so OCR can still use the original.
      const { totalPages, text } = await extractText(file.slice(), { mergePages: false });
      const pages = Array.isArray(text) ? text : [text];
      if (totalPages > 0 && letterCount(pages.join("\n")) / totalPages >= MIN_LETTERS_PER_PAGE) {
        return { text: joinPages(pages), method: "PDF_TEXT", pageCount: totalPages };
      }
    } catch {
      // Damaged or unusual PDF: OCR may still read it.
    }
  }
  let { pages } = await ocr(file, fileName, mimeType);
  // OCR occasionally returns a page (nearly) empty. Read once more and keep the better reading of each page.
  if (pages.length > 1 && pages.some((page) => letterCount(page) < MIN_LETTERS_PER_PAGE)) {
    try {
      const second = await ocr(file, fileName, mimeType);
      if (second.pages.length === pages.length) {
        pages = pages.map((page, i) => (letterCount(second.pages[i]) > letterCount(page) ? second.pages[i] : page));
      }
    } catch {
      // Keep the first reading; the AI notes and the review screen flag the weak page.
    }
  }
  return { text: joinPages(pages), method: "OCR", pageCount: pages.length };
}

function joinPages(pages: string[]): string {
  return pages.map((page, i) => `--- Page ${i + 1} ---\n${page.trim()}`).join("\n\n");
}
