"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ScopeOption } from "@/lib/reports/queries";
import { requestReport } from "./actions";

type Kind = "TRACKER" | "COUNTRY" | "UNIVERSITY" | "PROGRAMME";

const KIND_LABELS: Record<Kind, string> = {
  TRACKER: "My tracked programmes",
  COUNTRY: "A country",
  UNIVERSITY: "A university",
  PROGRAMME: "A programme",
};

export function NewReportDialog({ scopes }: { scopes: { countries: ScopeOption[]; universities: ScopeOption[]; programmes: ScopeOption[] } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("TRACKER");
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const options = kind === "COUNTRY" ? scopes.countries : kind === "UNIVERSITY" ? scopes.universities : kind === "PROGRAMME" ? scopes.programmes : [];
  const scopeItems = Object.fromEntries(options.map((o) => [o.id, o.label]));
  const ready = kind === "TRACKER" || !!scopeId;

  function submit() {
    const scope = options.find((o) => o.id === scopeId);
    startTransition(async () => {
      const result = await requestReport(kind === "TRACKER" ? { kind } : { kind, scopeId, scopeLabel: scope?.label });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setOpen(false);
      toast.success("Report requested. It usually takes under a minute.");
      router.push(`/reports/${result.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon />
        New report
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New report</DialogTitle>
          <DialogDescription>
            Built from the facts the research agent has verified, with changes from the last 7 days and a short AI summary.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="report-kind">Report on</Label>
            <Select
              items={KIND_LABELS}
              value={kind}
              onValueChange={(value) => {
                if (!value) return;
                setKind(value as Kind);
                setScopeId(null);
              }}
            >
              <SelectTrigger id="report-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {kind !== "TRACKER" ? (
            <div className="space-y-1.5">
              <Label htmlFor="report-scope">{KIND_LABELS[kind].replace(/^A /, "").replace(/^./, (c) => c.toUpperCase())}</Label>
              <Select items={scopeItems} value={scopeId} onValueChange={(value) => setScopeId(value as string | null)}>
                <SelectTrigger id="report-scope" className="w-full">
                  <SelectValue placeholder="Choose…" />
                </SelectTrigger>
                <SelectContent>
                  {options.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={!ready || pending}>
            {pending ? "Requesting…" : "Create report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
