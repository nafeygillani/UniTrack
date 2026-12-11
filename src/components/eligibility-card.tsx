import Link from "next/link";
import { ExternalLinkIcon, LoaderCircleIcon, TriangleAlertIcon } from "lucide-react";
import { EligibilityBadge } from "@/components/eligibility-badge";
import { EligibilityCheckButton } from "@/components/eligibility-check-button";
import { RefreshWhilePending } from "@/components/refresh-while-pending";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/catalogue/facts";
import type { CheckResult } from "@/lib/eligibility/checks";
import { REQUIREMENT_LABELS } from "@/lib/eligibility/labels";
import type { EligibilityView } from "@/lib/eligibility/queries";

/** Eligibility for one programme: overall status, then each requirement with its checks, quotes and sources. */
export function EligibilityCard({ programmeId, eligibility }: { programmeId: string; eligibility: EligibilityView | null }) {
  const checked = eligibility?.overall != null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Your eligibility
          {eligibility?.overall ? <EligibilityBadge status={eligibility.overall} /> : null}
        </CardTitle>
        <CardDescription>
          {checked
            ? `Checked against your confirmed profile${eligibility?.evaluatedAt ? ` on ${formatDate(eligibility.evaluatedAt)}` : ""}. A guide only: the university decides.`
            : "Compare this programme’s requirements with your confirmed academic profile."}
        </CardDescription>
        <CardAction>
          {eligibility?.checking ? (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" aria-hidden />
              Checking…
            </span>
          ) : (
            <EligibilityCheckButton programmeId={programmeId} again={checked} />
          )}
        </CardAction>
      </CardHeader>
      {eligibility?.checking ? <RefreshWhilePending /> : null}
      {eligibility?.error ? (
        <CardContent>
          <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
            <TriangleAlertIcon className="size-4 shrink-0" aria-hidden />
            {eligibility.error}
          </p>
        </CardContent>
      ) : null}
      {checked && eligibility ? <EligibilityDetails eligibility={eligibility} /> : null}
    </Card>
  );
}

function EligibilityDetails({ eligibility }: { eligibility: EligibilityView }) {
  if (!eligibility.hasProfile) {
    return (
      <CardContent className="text-sm text-muted-foreground">
        Add and confirm your academic profile in{" "}
        <Link href="/documents" className="underline underline-offset-4 hover:text-foreground">
          My Documents
        </Link>{" "}
        to see how you compare.
      </CardContent>
    );
  }
  const byKey = new Map<string, CheckResult[]>();
  for (const r of eligibility.results) byKey.set(r.factKey, [...(byKey.get(r.factKey) ?? []), r]);
  const keys = Object.keys(REQUIREMENT_LABELS).filter((k) => byKey.has(k));

  return (
    <CardContent>
      <dl className="divide-y">
        {keys.map((key) => {
          const requirement = eligibility.requirements.find((r) => r.factKey === key);
          return (
            <div key={key} className="grid gap-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[14rem_1fr] md:gap-4">
              <dt className="space-y-1 text-sm font-medium">
                <p>{REQUIREMENT_LABELS[key]}</p>
                {requirement?.previousCycle ? <p className="text-xs font-normal text-muted-foreground">From the {requirement.academicYear} cycle</p> : null}
              </dt>
              <dd className="space-y-3 text-sm">
                {byKey.get(key)!.map((r, i) => (
                  <ResultView key={i} result={r} />
                ))}
                {requirement ? (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none hover:text-foreground">Full requirement</summary>
                    <p className="mt-1 whitespace-pre-line">{requirement.text}</p>
                    {requirement.sourceUrl ? (
                      <a href={requirement.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground">
                        Official source
                        <ExternalLinkIcon className="size-3" aria-hidden />
                      </a>
                    ) : null}
                  </details>
                ) : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </CardContent>
  );
}

function ResultView({ result }: { result: CheckResult }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-start gap-2">
        <EligibilityBadge status={result.status} className="mt-0.5" />
        <span className="min-w-0 flex-1">{result.summary}</span>
      </div>
      {result.detail ? <p className="text-xs whitespace-pre-line text-muted-foreground">{result.detail}</p> : null}
      {result.quote ? <blockquote className="border-l-2 pl-2 text-xs text-muted-foreground">“{result.quote}”</blockquote> : null}
      {result.sourceUrl ? (
        <a href={result.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Source
          <ExternalLinkIcon className="size-3" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}
