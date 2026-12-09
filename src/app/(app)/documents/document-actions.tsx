"use client";

import { useTransition } from "react";
import Link from "next/link";
import { ExternalLinkIcon, RotateCwIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ExtractionStatus } from "@/lib/documents/kinds";
import { deleteDocument, documentLink, rereadDocument } from "./actions";

export function DocumentActions({ id, fileName, status, extractable }: { id: string; fileName: string; status: ExtractionStatus; extractable: boolean }) {
  const [pending, startTransition] = useTransition();

  function open() {
    // Open the tab synchronously (popup blockers), then point it at the short-lived link.
    const tab = window.open("about:blank", "_blank");
    startTransition(async () => {
      const result = await documentLink(id);
      if (!result.ok || !result.url) {
        tab?.close();
        toast.error(result.ok ? "Could not open the document." : result.message);
        return;
      }
      if (tab) {
        tab.opener = null;
        tab.location.href = result.url;
      }
    });
  }

  function reread() {
    const note = status === "CONFIRMED" ? " Your saved profile is not changed; you review the new draft first." : "";
    if (status !== "FAILED" && !window.confirm(`Read "${fileName}" again? The current draft is replaced.${note}`)) return;
    startTransition(async () => {
      const result = await rereadDocument(id);
      if (!result.ok) toast.error(result.message);
      else toast.success("Reading it again; this takes about a minute.");
    });
  }

  function remove() {
    if (!window.confirm(`Delete "${fileName}"? The file is removed permanently. Data you already confirmed stays in your profile.`)) return;
    startTransition(async () => {
      const result = await deleteDocument(id);
      if (!result.ok) toast.error(result.message);
      else toast.success("Deleted.");
    });
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      {status === "READY" ? (
        <Button size="sm" nativeButton={false} render={<Link href={`/documents/review/${id}`} />}>
          Review
        </Button>
      ) : null}
      {extractable && ["READY", "FAILED", "DISMISSED", "CONFIRMED"].includes(status) ? (
        <Button size="sm" variant="ghost" onClick={reread} disabled={pending} aria-label={`Read ${fileName} again`} title="Read again">
          <RotateCwIcon />
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={open} disabled={pending} aria-label={`Open ${fileName}`}>
        <ExternalLinkIcon />
        Open
      </Button>
      <Button size="sm" variant="ghost" onClick={remove} disabled={pending} aria-label={`Delete ${fileName}`}>
        <Trash2Icon />
      </Button>
    </div>
  );
}
