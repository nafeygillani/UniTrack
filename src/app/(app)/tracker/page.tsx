import { Suspense } from "react";
import Link from "next/link";
import { CompassIcon, ListChecksIcon } from "lucide-react";
import { EligibilityBadge } from "@/components/eligibility-badge";
import { EmptyState, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { TrackButton } from "@/components/track-button";
import { TrackingStatusSelect } from "@/components/tracking-status-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/catalogue/facts";
import { listTrackedProgrammes, type TrackedProgramme } from "@/lib/catalogue/queries";
import { getEligibilityOverview, type EligibilityOverviewItem } from "@/lib/eligibility/queries";

export const metadata = { title: "My Tracker" };

export default function TrackerPage() {
  return (
    <>
      <PageHeader
        title="My Tracker"
        description="Every programme you track, with its non-EU deadline, your status and when its sources were last checked."
      />
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <TrackerContent />
      </Suspense>
    </>
  );
}

async function TrackerContent() {
  const [programmes, eligibility] = await Promise.all([listTrackedProgrammes(), getEligibilityOverview()]);
  if (programmes.length === 0) {
    return (
      <EmptyState
        icon={ListChecksIcon}
        title="Nothing tracked yet"
        description="Add programmes from Explore to see their deadlines and requirements here."
        action={
          <Button nativeButton={false} render={<Link href="/explore" />}>
            <CompassIcon />
            Explore programmes
          </Button>
        }
      />
    );
  }

  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Programme</TableHead>
              <TableHead>Country</TableHead>
              <TableHead>Non-EU deadline</TableHead>
              <TableHead>Eligibility</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last checked</TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {programmes.map((p) => (
              <TableRow key={p.programmeId} className={p.trackingStatus === "ARCHIVED" ? "opacity-60" : undefined}>
                <TableCell className="max-w-80 pl-4 whitespace-normal">
                  <Link href={p.href} className="font-medium hover:underline underline-offset-4">
                    {p.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">{p.universityName}</p>
                </TableCell>
                <TableCell>{p.countryName}</TableCell>
                <TableCell className="max-w-72 whitespace-normal">
                  <Deadline programme={p} />
                </TableCell>
                <TableCell>
                  <Eligibility value={eligibility.get(p.programmeId)} />
                </TableCell>
                <TableCell>
                  <TrackingStatusSelect programmeId={p.programmeId} programmeName={p.name} status={p.trackingStatus} />
                </TableCell>
                <TableCell className="text-muted-foreground">{formatDate(p.lastCheckedAt) ?? "Not yet"}</TableCell>
                <TableCell className="pr-4 text-right">
                  <TrackButton programmeId={p.programmeId} programmeName={p.name} tracked />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <div className="grid gap-3 md:hidden">
        {programmes.map((p) => (
          <Card key={p.programmeId} size="sm" className={p.trackingStatus === "ARCHIVED" ? "opacity-60" : undefined}>
            <CardHeader>
              <CardTitle>
                <Link href={p.href} className="hover:underline underline-offset-4">
                  {p.name}
                </Link>
              </CardTitle>
              <CardDescription>
                {p.universityName} · {p.countryName}
              </CardDescription>
              <CardAction>
                <TrackButton programmeId={p.programmeId} programmeName={p.name} tracked />
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Non-EU deadline</p>
                <Deadline programme={p} />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Eligibility</p>
                <Eligibility value={eligibility.get(p.programmeId)} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <TrackingStatusSelect programmeId={p.programmeId} programmeName={p.name} status={p.trackingStatus} />
                <span className="text-xs text-muted-foreground">
                  Checked: {formatDate(p.lastCheckedAt) ?? "not yet"}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}

function Eligibility({ value }: { value: EligibilityOverviewItem | undefined }) {
  if (value?.checking) return <span className="text-xs text-muted-foreground">Checking…</span>;
  if (!value?.overall) return <span className="text-xs text-muted-foreground italic">Not checked yet</span>;
  return <EligibilityBadge status={value.overall} />;
}

function Deadline({ programme }: { programme: TrackedProgramme }) {
  const { headline, previousHeadline } = programme;
  return (
    <div className="space-y-1">
      {headline ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span>{headline.displayValue ?? "—"}</span>
          <StatusBadge status={headline.status} />
        </div>
      ) : (
        <span className="text-muted-foreground italic">Not checked yet</span>
      )}
      {previousHeadline ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Badge variant="outline" className="text-muted-foreground">
            Last cycle
          </Badge>
          {previousHeadline.displayValue}
        </div>
      ) : null}
    </div>
  );
}
