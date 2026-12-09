"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowDownIcon, ArrowUpIcon, ImagePlusIcon, UploadIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { combineImagesToPdf } from "@/lib/documents/combine-images";
import {
  ALLOWED_MIME_TYPES,
  DOCUMENT_KIND_LABELS,
  DOCUMENT_KINDS,
  EXTENSIONS,
  formatBytes,
  isExtracted,
  MAX_DOCUMENT_BYTES,
  type AllowedMimeType,
  type DocumentKind,
} from "@/lib/documents/kinds";
import { createClient } from "@/lib/supabase/client";
import { registerDocument } from "./actions";

const MAX_PAGES = 20;
/** Photos are shrunk when combined, so each may be larger than the 10 MB upload limit. */
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

type Page = { key: string; file: File };

export function UploadCard({ userId }: { userId: string }) {
  const [kind, setKind] = useState<DocumentKind>("TRANSCRIPT");
  const [pages, setPages] = useState<Page[]>([]);
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const isPdf = (f: File) => f.type === "application/pdf";
  const hasPdf = pages.some((p) => isPdf(p.file));

  function add(list: FileList | null) {
    // Copy first: the FileList is live and resetting the input (so the same file can be picked again) empties it.
    const chosen = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    if (!chosen.length) return;
    const next = [...pages];
    for (const file of chosen) {
      if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
        toast.error(`${file.name}: only PDF, JPG, PNG or WebP files.`);
        continue;
      }
      if (isPdf(file) && (next.length > 0 || chosen.length > 1)) {
        toast.error("A PDF already contains its pages: upload it on its own.");
        continue;
      }
      if (next.some((p) => isPdf(p.file))) {
        toast.error("Pictures can't be added to a PDF. Remove the PDF first.");
        continue;
      }
      if (file.size > (isPdf(file) ? MAX_DOCUMENT_BYTES : MAX_IMAGE_BYTES)) {
        toast.error(`${file.name} is too large (${formatBytes(file.size)}).`);
        continue;
      }
      if (next.length >= MAX_PAGES) {
        toast.error(`At most ${MAX_PAGES} pages per document.`);
        break;
      }
      next.push({ key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`, file });
    }
    setPages(next);
  }

  function move(index: number, by: -1 | 1) {
    setPages((current) => {
      const next = [...current];
      const [page] = next.splice(index, 1);
      next.splice(index + by, 0, page);
      return next;
    });
  }

  function upload() {
    if (!pages.length) return;
    startTransition(async () => {
      try {
        let body: Blob;
        let mimeType: AllowedMimeType;
        let fileName: string;
        const single = pages.length === 1 ? pages[0].file : null;
        if (single && single.size <= MAX_DOCUMENT_BYTES) {
          body = single;
          mimeType = single.type as AllowedMimeType;
          fileName = single.name;
        } else {
          setStep(pages.length > 1 ? `Combining ${pages.length} pages…` : "Shrinking the picture…");
          body = await combineImagesToPdf(pages.map((p) => p.file));
          mimeType = "application/pdf";
          fileName = pages.length > 1 ? `${DOCUMENT_KIND_LABELS[kind].split(" (")[0]} (${pages.length} pages).pdf` : `${pages[0].file.name.replace(/\.[^.]+$/, "")}.pdf`;
        }
        if (body.size > MAX_DOCUMENT_BYTES) {
          toast.error(`The document is ${formatBytes(body.size)}, over the 10 MB limit. Try fewer or smaller pictures.`);
          return;
        }

        setStep("Uploading…");
        // The object name is random: the original file name is stored separately and never used in paths.
        const storagePath = `${userId}/${crypto.randomUUID()}.${EXTENSIONS[mimeType]}`;
        const uploaded = await createClient().storage.from("documents").upload(storagePath, body, { contentType: mimeType, upsert: false });
        if (uploaded.error) {
          console.error("storage upload failed", uploaded.error);
          toast.error(`Upload failed: ${uploaded.error.message}`);
          return;
        }
        const result = await registerDocument({ kind, fileName: fileName.slice(0, 200), storagePath, mimeType, sizeBytes: body.size });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        toast.success(isExtracted(kind) ? "Uploaded. Reading it now; this takes about a minute." : "Uploaded.");
        setPages([]);
      } catch (error) {
        console.error("preparing the document failed", error);
        toast.error(`Could not prepare the document: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        setStep("");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload a document</CardTitle>
        <CardDescription>
          A PDF, or one or more pictures (JPG, PNG, WebP), one per page: several pictures are combined into one PDF, in the order shown. Files are private to
          you. Transcripts, degree certificates and English test results are read by AI to draft your profile; nothing is added until you review and
          confirm it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[16rem_1fr] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="document-kind">Type</Label>
            <Select items={DOCUMENT_KIND_LABELS} value={kind} onValueChange={(value) => value && setKind(value as DocumentKind)}>
              <SelectTrigger id="document-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {DOCUMENT_KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="document-file">{pages.length ? "Add more pages" : "Files"}</Label>
            <input
              ref={input}
              id="document-file"
              type="file"
              multiple
              accept={ALLOWED_MIME_TYPES.join(",")}
              disabled={pending || hasPdf}
              onChange={(event) => add(event.target.files)}
              className="block w-full rounded-md border bg-transparent px-2 py-1.5 text-sm file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-sm file:font-medium disabled:opacity-50"
            />
          </div>
        </div>

        {pages.length ? (
          <ol className="divide-y rounded-lg border">
            {pages.map((p, i) => (
              <li key={p.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-14 shrink-0 text-xs text-muted-foreground">{isPdf(p.file) ? "PDF" : `Page ${i + 1}`}</span>
                <span className="min-w-0 flex-1 truncate">{p.file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(p.file.size)}</span>
                <div className="flex shrink-0 items-center">
                  <Button variant="ghost" size="icon" disabled={pending || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.file.name} up`}>
                    <ArrowUpIcon />
                  </Button>
                  <Button variant="ghost" size="icon" disabled={pending || i === pages.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.file.name} down`}>
                    <ArrowDownIcon />
                  </Button>
                  <Button variant="ghost" size="icon" disabled={pending} onClick={() => setPages((c) => c.filter((x) => x.key !== p.key))} aria-label={`Remove ${p.file.name}`}>
                    <XIcon />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {pages.length > 1 ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ImagePlusIcon className="size-3.5" aria-hidden />
              {pages.length} pictures will be combined into one PDF
            </span>
          ) : null}
          <Button onClick={upload} disabled={!pages.length || pending}>
            <UploadIcon />
            {pending ? step || "Uploading…" : pages.length > 1 ? `Upload ${pages.length} pages` : "Upload"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
