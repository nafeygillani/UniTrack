import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLinkIcon } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { PageHeader } from "@/components/page-header";
import { ProgrammeMeta } from "@/components/programme-meta";
import { UNVERIFIED_TITLES, UnverifiedBadge } from "@/components/unverified-badge";
import { TrackButton } from "@/components/track-button";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getUniversityWithProgrammes, programmeHref } from "@/lib/catalogue/queries";

export const metadata = { title: "Programmes" };

export default function UniversityPage({ params }: PageProps<"/explore/[country]/[university]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ country, university }) => (
        <UniversityContent isoCode={country} slug={university} />
      ))}
    </Suspense>
  );
}

async function UniversityContent({ isoCode, slug }: { isoCode: string; slug: string }) {
  const uni = await getUniversityWithProgrammes(isoCode, slug);
  if (!uni) notFound();

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Explore", href: "/explore" },
          { label: uni.country.name, href: `/explore/${uni.country.isoCode.toLowerCase()}` },
          { label: uni.shortName ?? uni.name },
        ]}
      />
      <PageHeader
        title={uni.name}
        badge={uni.isVerified ? null : <UnverifiedBadge title={UNVERIFIED_TITLES.university} />}
        description={uni.description ?? `${uni.city ?? uni.country.name} · ${uni.programmes.length} programmes`}
        actions={
          uni.officialWebsite ? (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a href={uni.officialWebsite} target="_blank" rel="noreferrer" />}
            >
              Official website
              <ExternalLinkIcon />
            </Button>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {uni.programmes.map((p) => {
          const href = programmeHref(uni.country.isoCode, uni.slug, p.slug);
          return (
            <Card key={p.id}>
              <CardHeader>
                <CardTitle>
                  <Link href={href} className="hover:underline underline-offset-4">
                    {p.name}
                  </Link>
                </CardTitle>
                {p.curriculum ? <CardDescription>{p.curriculum}</CardDescription> : null}
                <CardAction>
                  <TrackButton programmeId={p.id} programmeName={p.name} tracked={p.trackingStatus !== null} />
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-3">
                <ProgrammeMeta
                  degreeClass={p.degreeClass}
                  nationalCode={p.nationalCode}
                  language={p.language}
                  isFullyEnglish={p.isFullyEnglish}
                  campus={p.campus}
                  status={p.status}
                  fields={p.fields}
                />
                <Link href={href} className="text-sm font-medium text-primary hover:underline underline-offset-4">
                  Deadlines, requirements and sources →
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
