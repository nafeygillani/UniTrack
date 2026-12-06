import Link from "next/link";
import { CalendarClockIcon, CompassIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VERIFICATION_DESCRIPTIONS, VERIFICATION_STATUSES } from "@/lib/domain/verification";

export const metadata = { title: "Dashboard" };

const STATS = [
  { label: "Tracked programmes" },
  { label: "Countries" },
  { label: "Accepting applications" },
  { label: "Deadlines unannounced" },
] as const;

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your tracked programmes, upcoming deadlines and the latest verified changes."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATS.map((stat) => (
          <Card key={stat.label} size="sm">
            <CardHeader>
              <CardDescription>{stat.label}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">0</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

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
