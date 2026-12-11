import { Suspense } from "react";
import Link from "next/link";
import { CalendarClockIcon, CompassIcon } from "lucide-react";
import { EligibilityBadge } from "@/components/eligibility-badge";
import { EmptyState, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/catalogue/facts";
import { getDashboardCounts, listTrackedProgrammes } from "@/lib/catalogue/queries";
import { CHECK_STATUSES } from "@/lib/eligibility/checks";
import { getEligibilityOverview } from "@/lib/eligibility/queries";
import { getUpcomingForTracked, listNotifications } from "@/lib/reports/queries";
import { VERIFICATION_DESCRIPTIONS, VERIFICATION_STATUSES } from "@/lib/domain/verification";

export const metadata = { title: "Dashboard" };


export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your tracked programmes, upcoming deadlines and the latest verified changes."
      />

      <Suspense fallback={<Skeleton className="h-24 w-full rounded-xl" />}>
        <Overview />
      </Suspense>

      <div className="grid gap-4 lg:grid-cols-2">
        <Suspense fallback={<Skeleton className="h-56 w-full rounded-xl" />}>
          <UpcomingCard />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-56 w-full rounded-xl" />}>
          <LatestCard />
        </Suspense>
      </div>

      <Suspense fallback={<Skeleton className="h-40 w-full rounded-xl" />}>
        <EligibilitySummary />
      </Suspense>

      <Card>
        <CardHeader>
          <CardTitle>How to read verification badges</CardTitle>
          <CardDescription>
            Every deadline and requirement carries one of these states, with its official source.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {VERIFICATION_STATUSES.map((status) => (
              <li key={status} className="flex items-start gap-3">
                <StatusBadge status={status} className="mt-0.5 w-28 justify-center" />
                <span className="text-sm text-muted-foreground">
                  {VERIFICATION_DESCRIPTIONS[status]}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}

async function Overview() {
  const counts = await getDashboardCounts();
  const stats = [
    { label: "Tracked programmes", value: counts.tracked, href: "/tracker" },
    { label: "Programmes in catalogue", value: counts.programmes, href: "/explore" },
    { label: "Countries", value: counts.countries, href: "/explore" },
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href} className="rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Card size="sm" className="transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardDescription>{stat.label}</CardDescription>
                <CardTitle className="text-2xl tabular-nums">{stat.value}</CardTitle>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
      {counts.tracked === 0 ? (
        <EmptyState
          icon={CalendarClockIcon}
          title="No programmes tracked yet"
          description="Browse the catalogue and add the specific programmes you want to follow. Deadlines and changes will show up here."
          action={
            <Button nativeButton={false} render={<Link href="/explore" />}>
              <CompassIcon />
              Explore programmes
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

async function EligibilitySummary() {
  const [programmes, eligibility] = await Promise.all([listTrackedProgrammes(), getEligibilityOverview()]);
  const active = programmes.filter((p) => p.trackingStatus !== "ARCHIVED");
  if (active.length === 0) return null;
  const rank = (id: string) => {
    const overall = eligibility.get(id)?.overall;
    return overall ? CHECK_STATUSES.indexOf(overall) : -1;
  };
  const sorted = [...active].sort((a, b) => rank(b.programmeId) - rank(a.programmeId));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your eligibility</CardTitle>
        <CardDescription>Tracked programmes checked against your confirmed profile. Open a programme to see each requirement.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {sorted.map((p) => {
            const e = eligibility.get(p.programmeId);
            return (
              <li key={p.programmeId} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <Link href={p.href} className="min-w-0 text-sm hover:underline underline-offset-4">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted-foreground"> · {p.universityName}</span>
                </Link>
                {e?.checking ? (
                  <span className="text-xs text-muted-foreground">Checking…</span>
                ) : e?.overall ? (
                  <EligibilityBadge status={e.overall} />
                ) : (
                  <span className="text-xs text-muted-foreground italic">Not checked yet</span>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

async function UpcomingCard() {
  const upcoming = await getUpcomingForTracked(6);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upcoming deadlines</CardTitle>
        <CardDescription>Confirmed or estimated dates of the programmes you track.</CardDescription>
      </CardHeader>
      <CardContent>
        {upcoming.length ? (
          <ul className="divide-y">
            {upcoming.map((u) => (
              <li key={`${u.programmeId}-${u.fieldKey}`} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{u.label}</p>
                  <Link href={u.href} className="block truncate text-xs text-muted-foreground hover:underline underline-offset-4">
                    {u.universityName} – {u.programmeName}
                  </Link>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-sm">
                  <span>{formatDate(u.date)}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {u.daysLeft === 0 ? "today" : `in ${u.daysLeft} days`}
                    <StatusBadge status={u.status} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No confirmed or estimated dates ahead for your tracked programmes.</p>
        )}
      </CardContent>
    </Card>
  );
}

async function LatestCard() {
  const { items } = await listNotifications(5);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Latest changes and reminders</CardTitle>
        <CardDescription>
          Alerts for your tracked programmes. Full details in{" "}
          <Link href="/reports" className="underline underline-offset-4">
            AI Reports
          </Link>
          .
        </CardDescription>
      </CardHeader>
      <CardContent>
        {items.length ? (
          <ul className="divide-y">
            {items.map((n) => (
              <li key={n.id} className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
                {n.href ? (
                  <Link href={n.href} className="text-sm font-medium hover:underline underline-offset-4">
                    {n.title}
                  </Link>
                ) : (
                  <p className="text-sm font-medium">{n.title}</p>
                )}
                {n.body ? <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p> : null}
                <p className="text-xs text-muted-foreground">{formatDate(n.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No alerts yet. They appear after the daily check finds a change or a deadline is near.</p>
        )}
      </CardContent>
    </Card>
  );
}
