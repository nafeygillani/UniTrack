import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRightIcon, MapPinIcon } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { PageHeader } from "@/components/page-header";
import { UNVERIFIED_TITLES, UnverifiedBadge } from "@/components/unverified-badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCountryWithUniversities } from "@/lib/catalogue/queries";

export const metadata = { title: "Universities" };

export default function CountryPage({ params }: PageProps<"/explore/[country]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ country }) => (
        <CountryContent isoCode={country} />
      ))}
    </Suspense>
  );
}

async function CountryContent({ isoCode }: { isoCode: string }) {
  const country = await getCountryWithUniversities(isoCode);
  if (!country) notFound();
  const base = `/explore/${country.isoCode.toLowerCase()}`;

  return (
    <>
      <Breadcrumbs items={[{ label: "Explore", href: "/explore" }, { label: country.name }]} />
      <PageHeader
        title={`Universities in ${country.name}`}
        badge={country.isVerified ? null : <UnverifiedBadge title={UNVERIFIED_TITLES.country} />}
        description="Two-year, English-taught master's programmes in AI, computer science and data science."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {country.universities.map((u) => (
          <Link
            key={u.slug}
            href={`${base}/${u.slug}`}
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Card className="h-full transition-colors group-hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-start justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2">
                    {u.name}
                    {u.isVerified ? null : <UnverifiedBadge title={UNVERIFIED_TITLES.university} />}
                  </span>
                  <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </CardTitle>
                <CardDescription className="space-y-2">
                  <span className="flex items-center gap-1">
                    <MapPinIcon className="size-3.5" aria-hidden />
                    {u.city ?? "—"} · {u.programmeCount} {u.programmeCount === 1 ? "programme" : "programmes"}
                  </span>
                  <span className="line-clamp-2 block">{u.programmeNames.join(" · ")}</span>
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
