/**
 * DeepSeek OCR API (POST /v1/tools/ocr): text of a PDF or image, page by page.
 * The file is not stored by DeepSeek nor passed to a chat model. Billed per page.
 */

const OCR_URL = "https://api.deepseek.com/v1/tools/ocr";

export type OcrResult = { pages: string[] };
export type Ocr = (file: Uint8Array, fileName: string, mimeType: string) => Promise<OcrResult>;

type OcrResponse = {
  pages?: { index: number; text: string; finish_reason?: string }[];
  error?: { message?: string };
};

/** Page-by-page recognition keeps layout tokens; keep the referenced text, drop the boxes. */
export function cleanOcrText(raw: string): string {
  return raw
    .replace(/<｜box｜>[\s\S]*?<｜\/box｜>/g, "")
    .replace(/<｜\/?ref｜>/g, "")
    .replace(/<｜[^｜]*｜>/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function createDeepseekOcr(apiKey: string, fetchImpl: typeof fetch = fetch): Ocr {
  return async (file, fileName, mimeType) => {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
      const form = new FormData();
      form.append("purpose", "text_recognition");
      form.append("file", new Blob([file as BlobPart], { type: mimeType }), fileName);
      const response = await fetchImpl(OCR_URL, {
        method: "POST",
        signal: AbortSignal.timeout(200_000),
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as OcrResponse;
      if (response.ok && body.pages) {
        return { pages: [...body.pages].sort((a, b) => a.index - b.index).map((p) => cleanOcrText(p.text)) };
      }
      lastError = new Error(`OCR failed: ${body.error?.message ?? `HTTP ${response.status}`}`);
      // Busy or internal error: retry. Anything else (bad file, password, too large) will not improve.
      const transient = [429, 500, 503].includes(response.status) || /temporarily unavailable|Internal Server Error/i.test(body.error?.message ?? "");
      if (!transient) break;
    }
    throw lastError ?? new Error("OCR failed");
  };
}
