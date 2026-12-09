import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClockIcon, ExternalLinkIcon, LoaderIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react";
import { z } from "zod";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { JobStatusBadge } from "@/components/job-status-badge";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/catalogue/facts";
import { VERIFICATION_LABELS } from "@/lib/domain/verification";
import { STATUS_ORDER, type ChangeLine, type FactLine, type ProgrammeSection, type ReportContent } from "@/lib/reports/content";
import { getReport } from "@/lib/reports/queries";
import { RefreshWhilePending } from "@/components/refresh-while-pending";

export const metadata = { title: "Report" };

export default function ReportPage({ params }: PageProps<"/reports/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ id }) => (
        <ReportContentView id={id} />
      ))}
    </Suspense>
  );
}

async function ReportContentView({ id }: { id: string }) {
  if (!z.uuid().safeParse(id).success) notFound();
  const report = await getReport(id);
  if (!report) notFound();
  const pending = report.status === "QUEUED" || report.status === "RUNNING";
  const period =
    report.period_start && report.period_end ? `Changes from ${formatDate(report.period_start)} to ${formatDate(report.period_end)}` : null;

  return (
    <>
      <Breadcrumbs items={[{ label: "AI Reports", href: "/reports" }, { label: report.title }]} />
      <PageHeader
        title={report.title}
        description={[formatDate(report.completed_at ?? report.created_at), period].filter(Boolean).join(" · ")}
        badge={report.status === "COMPLETED" ? null : <JobStatusBadge status={report.status} />}
      />
      {pending ? (
        <>
          <RefreshWhilePending />
          <Card>
            <CardContent className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <LoaderIcon className="size-4 animate-spin" aria-hidden />
              {report.status === "QUEUED" ? "Waiting for the report job to start…" : "Reading the latest verified facts…"}
            </CardContent>
          </Card>
        </>
      ) : null}
      {report.status === "FAILED" ? (
        <Card className="border-red-600/30">
          <CardContent className="flex items-start gap-3 py-6 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4 text-red-600" aria-hidden />
            <span>{report.error ?? "The report could not be created."}</span>
          </CardContent>
        </Card>
      ) : null}
      {report.status === "COMPLETED" && report.content ? <ReportBody content={report.content} summary={report.summary} /> : null}
    </>
  );
}

function ReportBody({ content, summary }: { content: ReportContent; summary: string | null }) {
  const { totals } = content;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Programmes" value={totals.programmes} />
        <Stat label="Changes" value={totals.changes} hint={`${totals.verifiedChanges} found on an official page`} />
        <Stat label="Upcoming dates" value={totals.upcomingDates} />
        <Stat label="Failed checks" value={totals.failedChecks} warn={totals.failedChecks > 0} />
      </div>

      {summary ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SparklesIcon className="size-4" aria-hidden />
              Summary
            </CardTitle>
            <CardDescription>Written by AI from the facts below; every date it mentions was checked against them.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1.5 pl-5 text-sm">
              {summary.split("\n").map((line, i) => (
                <li key={i}>{line.replace(/^- /, "")}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClockIcon className="size-4" aria-hidden />
            Upcoming dates
          </CardTitle>
          <CardDescription>Future dates of the current intake, confirmed or estimated, soonest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {content.upcoming.length ? (
            <ul className="divide-y">
              {content.upcoming.map((u) => (
                <li key={`${u.programmeId}-${u.fieldKey}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{u.label}</p>
                    <Link href={u.href} className="text-xs text-muted-foreground hover:underline underline-offset-4">
                      {u.universityName} – {u.programmeName}
                    </Link>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span>{formatDate(u.date)}</span>
                    <Badge variant="outline">{u.daysLeft === 0 ? "today" : `${u.daysLeft} days`}</Badge>
                    <StatusBadge status={u.status} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No confirmed or estimated dates ahead.</p>
          )}
        </CardContent>
      </Card>

      {content.universities.map((u) => (
        <section key={`${u.countryName}-${u.name}`} className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">
            {u.name} <span className="text-sm font-normal text-muted-foreground">· {u.countryName}</span>
          </h2>
          {u.programmes.map((p) => (
            <ProgrammeCard key={p.id} programme={p} />
          ))}
        </section>
      ))}
    </div>
  );
}

function Stat({ label, value, hint, warn }: { label: string; value: number; hint?: string; warn?: boolean }) {
  return (
    <Card size="sm">
      <CardContent className="space-y-0.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={warn ? "text-2xl font-semibold text-red-700 dark:text-red-400" : "text-2xl font-semibold"}>{value}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function ProgrammeCard({ programme: p }: { programme: ProgrammeSection }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Link href={p.href} className="hover:underline underline-offset-4">
            {p.name}
          </Link>
          {p.listingVerified ? null : <Badge variant="outline">Listing not verified</Badge>}
        </CardTitle>
        <CardDescription>
          {p.cycle ? `${p.cycle.intakeLabel} (${p.cycle.academicYear})` : "No current intake"}
          {p.lastVerifiedAt ? ` · last verified ${formatDate(p.lastVerifiedAt)}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Changes in this period</h3>
          {p.changes.length ? <ChangeList changes={p.changes} /> : null}
          {p.noVerifiedChanges ? (
            <p className="text-sm text-muted-foreground">No verified changes{p.changes.length ? " (the changes above were not found on an official page)" : ""}.</p>
          ) : null}
        </div>

        {STATUS_ORDER.map((status) =>
          p.facts[status]?.length ? (
            <div key={status} className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <StatusBadge status={status} />
                <span className="text-muted-foreground">{p.facts[status]!.length}</span>
              </h3>
              <FactList facts={p.facts[status]!} />
            </div>
          ) : null,
        )}
        {Object.keys(p.facts).length === 0 ? <p className="text-sm text-muted-foreground">No facts found for the current intake yet.</p> : null}

        {p.previousCycle ? (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Last cycle ({p.previousCycle.academicYear}), as a guide</h3>
            <FactList facts={p.previousCycle.dates} muted />
          </div>
        ) : null}

        {p.failedChecks.length ? (
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-medium text-red-700 dark:text-red-400">
              <TriangleAlertIcon className="size-4" aria-hidden />
              Pages that could not be checked
            </h3>
            <ul className="space-y-1 text-sm">
              {p.failedChecks.map((f) => (
                <li key={f.url} className="space-y-0.5">
                  <ExternalLink url={f.url} label={f.label} />
                  <p className="text-xs text-muted-foreground">
                    {f.error ?? "Unknown error"}
                    {f.lastSuccessfulCheckAt ? ` · last read ${formatDate(f.lastSuccessfulCheckAt)}` : " · never read successfully"}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {p.sources.length ? (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Official sources ({p.sources.length})</summary>
            <ul className="mt-2 space-y-1">
              {p.sources.map((s) => (
                <li key={s.url}>
                  <ExternalLink url={s.url} label={s.label} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}

function FactList({ facts, muted }: { facts: FactLine[]; muted?: boolean }) {
  return (
    <dl className="divide-y rounded-lg border">
      {facts.map((f) => (
        <div key={f.fieldKey} className="grid gap-1 px-3 py-2 md:grid-cols-[13rem_1fr] md:gap-4">
          <dt className="text-sm font-medium">{f.label}</dt>
          <dd className={muted ? "space-y-0.5 text-sm text-muted-foreground" : "space-y-0.5 text-sm"}>
            <p>{f.value}</p>
            {f.note ? <p className="text-xs text-muted-foreground">{f.note}</p> : null}
            {f.sourceUrl ? (
              <p className="text-xs text-muted-foreground">
                <ExternalLink url={f.sourceUrl} label={f.sourceLabel} small />
                {f.verifiedAt ? ` · verified ${formatDate(f.verifiedAt)}` : ""}
              </p>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ChangeList({ changes }: { changes: ChangeLine[] }) {
  return (
    <ul className="divide-y rounded-lg border">
      {changes.map((c, i) => (
        <li key={i} className="space-y-1 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{c.label}</span>
            <span className="text-xs text-muted-foreground">{c.academicYear}</span>
            {c.newStatus ? <StatusBadge status={c.newStatus} /> : null}
            <span className="text-xs text-muted-foreground">{formatDate(c.detectedAt)}</span>
          </div>
          <p>
            <span className="text-muted-foreground">{c.previousValue ? "Now: " : "New: "}</span>
            {c.newValue ?? "—"}
          </p>
          {c.previousValue ? (
            <p className="text-muted-foreground">
              Was: <span className="line-through decoration-muted-foreground/50">{c.previousValue}</span>
              {c.previousStatus && c.previousStatus !== c.newStatus ? ` (${VERIFICATION_LABELS[c.previousStatus]})` : ""}
            </p>
          ) : null}
          {c.sourceUrl ? <ExternalLink url={c.sourceUrl} label={null} small /> : null}
        </li>
      ))}
    </ul>
  );
}

function ExternalLink({ url, label, small }: { url: string; label: string | null; small?: boolean }) {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={small ? "inline-flex items-center gap-1 text-xs underline underline-offset-4 hover:text-foreground" : "inline-flex items-center gap-1 font-medium hover:underline underline-offset-4"}
    >
      {label ?? host}
      <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
    </a>
  );
}
