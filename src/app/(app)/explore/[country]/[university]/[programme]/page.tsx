import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CalendarClockIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { EligibilityCard } from "@/components/eligibility-card";
import { PageHeader } from "@/components/page-header";
import { ProgrammeMeta } from "@/components/programme-meta";
import { StatusBadge } from "@/components/status-badge";
import { TrackButton } from "@/components/track-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  buildFactSections,
  formatDate,
  hasConfirmedDates,
  type FactRow,
  type FactView,
} from "@/lib/catalogue/facts";
import { getProgrammeDetail, type ProgrammeDetail, type SourceView } from "@/lib/catalogue/queries";
import { getEligibility } from "@/lib/eligibility/queries";

export const metadata = { title: "Programme" };

export default function ProgrammePage({ params }: PageProps<"/explore/[country]/[university]/[programme]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ country, university, programme }) => (
        <ProgrammeContent isoCode={country} universitySlug={university} programmeSlug={programme} />
      ))}
    </Suspense>
  );
}

async function ProgrammeContent({
  isoCode,
  universitySlug,
  programmeSlug,
}: {
  isoCode: string;
  universitySlug: string;
  programmeSlug: string;
}) {
  const p = await getProgrammeDetail(isoCode, universitySlug, programmeSlug);
  if (!p) notFound();

  const currentFacts = p.currentCycle?.facts ?? [];
  const sections = buildFactSections(p.country.isoCode, currentFacts, p.previousCycle?.facts ?? []);
  const countryHref = `/explore/${p.country.isoCode.toLowerCase()}`;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Explore", href: "/explore" },
          { label: p.country.name, href: countryHref },
          { label: p.university.name, href: `${countryHref}/${p.university.slug}` },
          { label: p.name },
        ]}
      />
      <PageHeader
        title={p.name}
        description={[p.university.name, p.curriculum].filter(Boolean).join(" · ")}
        actions={
          <>
            {p.officialUrl ? (
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={p.officialUrl} target="_blank" rel="noreferrer" />}
              >
                Official page
                <ExternalLinkIcon />
              </Button>
            ) : null}
            <TrackButton programmeId={p.id} programmeName={p.name} tracked={p.trackingStatus !== null} size="default" />
          </>
        }
      />

      <div className="space-y-2">
        <ProgrammeMeta
          degreeClass={p.degreeClass}
          nationalCode={p.nationalCode}
          language={p.language}
          isFullyEnglish={p.isFullyEnglish}
          campus={p.campus}
          status={p.status}
          fields={p.fields}
        />
        <p className="text-sm text-muted-foreground">
          {[p.durationText, p.ectsTotal ? `${p.ectsTotal} ECTS` : null].filter(Boolean).join(" · ")}
        </p>
      </div>

      {p.currentCycle && !hasConfirmedDates(currentFacts) ? (
        <UnannouncedNotice cycle={p.currentCycle.academicYear} previous={p.previousCycle?.academicYear ?? null} />
      ) : null}

      {p.notes || p.university.description ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <InfoIcon className="size-4 text-muted-foreground" aria-hidden />
              Notes
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm text-muted-foreground">
            {p.notes ? <p>{p.notes}</p> : null}
            {p.university.description ? <p>{p.university.description}</p> : null}
          </CardContent>
        </Card>
      ) : null}

      <Suspense fallback={<Skeleton className="h-40 w-full rounded-xl" />}>
        <ProgrammeEligibility programmeId={p.id} />
      </Suspense>

      {p.currentCycle ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">
            {p.currentCycle.intakeLabel}{" "}
            <span className="text-sm font-normal text-muted-foreground">· non-EU applicants</span>
          </h2>
          {sections.map((section) => (
            <Card key={section.id}>
              <CardHeader>
                <CardTitle>{section.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="divide-y">
                  {section.rows.map((row) => (
                    <FactRowView key={row.definition.key} row={row} previousYear={p.previousCycle?.academicYear ?? null} />
                  ))}
                </dl>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No admission cycle has been set up for this programme yet.</p>
      )}

      <SourcesCard sources={p.sources} />
    </>
  );
}

async function ProgrammeEligibility({ programmeId }: { programmeId: string }) {
  return <EligibilityCard programmeId={programmeId} eligibility={await getEligibility(programmeId)} />;
}

function UnannouncedNotice({ cycle, previous }: { cycle: string; previous: string | null }) {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm dark:border-amber-500/30 dark:bg-amber-950/30">
      <CalendarClockIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <div className="space-y-1">
        <p className="font-medium">Official {cycle} dates have not been announced yet</p>
        <p className="text-muted-foreground">
          No {cycle} deadline has been confirmed from an official source so far.
          {previous
            ? ` Where available, values from the ${previous} cycle are shown in grey and labelled "Last cycle". They are for reference only and usually change.`
            : null}
        </p>
      </div>
    </div>
  );
}

function FactRowView({ row, previousYear }: { row: FactRow; previousYear: string | null }) {
  return (
    <div className="grid gap-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[14rem_1fr] md:gap-4">
      <dt className="text-sm font-medium" title={row.definition.description}>
        {row.definition.label}
      </dt>
      <dd className="space-y-1.5 text-sm">
        {row.current ? <CurrentFact fact={row.current} /> : <span className="text-muted-foreground italic">Not checked yet</span>}
        {row.previous ? <PreviousFact fact={row.previous} year={previousYear} /> : null}
      </dd>
    </div>
  );
}

function CurrentFact({ fact }: { fact: FactView }) {
  const checked = formatDate(fact.verifiedAt ?? fact.retrievedAt);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span>{fact.displayValue ?? "—"}</span>
        <StatusBadge status={fact.status} />
      </div>
      {fact.evidenceQuote ? (
        <blockquote className="border-l-2 pl-2 text-xs text-muted-foreground">“{fact.evidenceQuote}”</blockquote>
      ) : null}
      {fact.note ? <p className="text-xs text-muted-foreground">{fact.note}</p> : null}
      {fact.sourceUrl || checked ? (
        <p className="text-xs text-muted-foreground">
          {fact.sourceUrl ? (
            <a href={fact.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">
              {fact.sourceLabel ?? hostname(fact.sourceUrl)}
            </a>
          ) : null}
          {fact.sourceUrl && checked ? " · " : null}
          {checked ? `checked ${checked}` : null}
        </p>
      ) : null}
    </div>
  );
}

function PreviousFact({ fact, year }: { fact: FactView; year: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <Badge variant="outline" className="text-muted-foreground">
        Last cycle{year ? ` · ${year}` : ""}
      </Badge>
      <span>{fact.displayValue ?? "—"}</span>
      {fact.sourceUrl ? (
        <a href={fact.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">
          source
        </a>
      ) : null}
    </div>
  );
}

const SOURCE_TYPE_LABELS: Record<SourceView["sourceType"], string> = {
  PROGRAMME_PAGE: "Programme page",
  ADMISSIONS_PAGE: "Admissions",
  ADMISSION_CALL: "Admission call",
  APPLICATION_PORTAL: "Application portal",
  INTERNATIONAL_PAGE: "International",
  FEES_PAGE: "Fees",
  FAQ: "FAQ",
  OTHER: "Other",
};

function SourcesCard({ sources }: { sources: ProgrammeDetail["sources"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Official sources</CardTitle>
        <CardDescription>The pages the research agent checks for this programme.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 space-y-0.5">
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-sm font-medium hover:underline underline-offset-4"
                >
                  <span className="truncate">{s.label ?? hostname(s.url)}</span>
                  <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </a>
                <p className="truncate text-xs text-muted-foreground">{hostname(s.url)}</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">{SOURCE_TYPE_LABELS[s.sourceType]}</Badge>
                <span>{checkLabel(s)}</span>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function checkLabel(s: SourceView): string {
  const when = formatDate(s.lastCheckedAt);
  if (s.lastCheckStatus === "FAILED") return when ? `Check failed ${when}` : "Check failed";
  if (s.lastCheckStatus === "SUCCESS" && when) return `Checked ${when}`;
  return "Not checked yet";
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
