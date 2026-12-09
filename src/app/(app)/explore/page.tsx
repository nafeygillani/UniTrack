import { Suspense } from "react";
import Link from "next/link";
import { ChevronRightIcon, GlobeIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CardGridSkeleton } from "@/components/catalogue-skeletons";
import { UNVERIFIED_TITLES, UnverifiedBadge } from "@/components/unverified-badge";
import { listCountries } from "@/lib/catalogue/queries";

export const metadata = { title: "Explore" };

export default function ExplorePage() {
  return (
    <>
      <PageHeader
        title="Explore"
        description="Pick a country, then a university, then the programmes you want to track."
        actions={
          <Button nativeButton={false} variant="outline" render={<Link href="/explore/add" />}>
            <PlusIcon />
            Add a programme
          </Button>
        }
      />
      <Suspense fallback={<CardGridSkeleton count={2} />}>
        <CountryGrid />
      </Suspense>
    </>
  );
}

async function CountryGrid() {
  const countries = await listCountries();
  if (countries.length === 0) {
    return (
      <EmptyState
        icon={GlobeIcon}
        title="No countries yet"
        description="The catalogue is empty. An admin can load it with npm run db:seed."
      />
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {countries.map((c) => (
        <Link
          key={c.isoCode}
          href={`/explore/${c.isoCode.toLowerCase()}`}
          className="group rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card className="h-full transition-colors group-hover:bg-muted/50">
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  {c.name}
                  {c.isVerified ? null : <UnverifiedBadge title={UNVERIFIED_TITLES.country} />}
                </span>
                <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </CardTitle>
              <CardDescription>
                {c.universityCount} {c.universityCount === 1 ? "university" : "universities"} ·{" "}
                {c.programmeCount} {c.programmeCount === 1 ? "programme" : "programmes"}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
      ))}
    </div>
  );
}
