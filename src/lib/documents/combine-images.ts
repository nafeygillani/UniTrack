/**
 * Browser-only: turns several photos or scans (one per page) into a single
 * PDF, so a multi-page document stays one document. Each image is drawn onto a
 * canvas (which also applies the photo's EXIF rotation), scaled down to a size
 * that keeps text readable, and stored as a JPEG page.
 */
import { PDFDocument } from "pdf-lib";

/** Longest side in pixels: plenty for OCR, keeps three phone photos well under 10 MB. */
const MAX_SIDE = 2400;
const JPEG_QUALITY = 0.85;
const A4_WIDTH_PT = 595;

async function toJpeg(file: File): Promise<{ bytes: ArrayBuffer; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    context.fillStyle = "#fff"; // transparent PNG areas become white, not black
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new Error("Could not convert the image");
    return { bytes: await blob.arrayBuffer(), width, height };
  } finally {
    bitmap.close();
  }
}

export async function combineImagesToPdf(files: File[]): Promise<Blob> {
  const pdf = await PDFDocument.create();
  for (const file of files) {
    const { bytes, width, height } = await toJpeg(file);
    const image = await pdf.embedJpg(bytes);
    // A4-wide pages, height following the photo's proportions.
    const page = pdf.addPage([A4_WIDTH_PT, (A4_WIDTH_PT * height) / width]);
    page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
