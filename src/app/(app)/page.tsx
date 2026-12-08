import { Suspense } from "react";
import Link from "next/link";
import { CalendarClockIcon, CompassIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDashboardCounts } from "@/lib/catalogue/queries";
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
