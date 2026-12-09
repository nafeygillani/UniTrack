import { Suspense } from "react";
import Link from "next/link";
import { CheckIcon, GraduationCapIcon, PencilIcon, SparklesIcon } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/catalogue/facts";
import { coursesEcts, ECTS_SOURCE, estimateEcts } from "@/lib/documents/ects";
import { COURSE_CATEGORY_LABELS, ENGLISH_TEST_LABELS, type CourseCategory } from "@/lib/documents/kinds";
import { getCurrentProfile, listDocuments, listProfileVersions } from "@/lib/documents/queries";

export const metadata = { title: "Academic profile" };

export default function ProfilePage() {
  return (
    <>
      <Breadcrumbs items={[{ label: "My Documents", href: "/documents" }, { label: "Academic profile" }]} />
      <Suspense fallback={<PageSkeleton />}>
        <Profile />
      </Suspense>
    </>
  );
}

async function Profile() {
  const [profile, versions, documents] = await Promise.all([getCurrentProfile(), listProfileVersions(), listDocuments()]);
  if (!profile) {
    return (
      <>
        <PageHeader title="Academic profile" />
        <EmptyState
          icon={GraduationCapIcon}
          title="No profile yet"
          description="Upload your transcript in My Documents and confirm what the AI finds, or fill the profile in by hand."
          action={
            <div className="flex gap-2">
              <Button nativeButton={false} render={<Link href="/documents" />}>
                Upload a transcript
              </Button>
              <Button variant="outline" nativeButton={false} render={<Link href="/documents/profile/edit" />}>
                Fill in by hand
              </Button>
            </div>
          }
        />
      </>
    );
  }

  const estimate = estimateEcts(profile.degree_duration_years, profile.total_credit_hours);
  const completedEcts = estimate && profile.completed_credit_hours != null ? coursesEcts(profile.completed_credit_hours, estimate) : null;
  const byCategory = new Map<CourseCategory, { credits: number; courses: number; unconfirmed: number }>();
  for (const c of profile.courses) {
    const row = byCategory.get(c.category) ?? { credits: 0, courses: 0, unconfirmed: 0 };
    row.credits += c.credits ?? 0;
    row.courses += 1;
    if (!c.category_confirmed) row.unconfirmed += 1;
    byCategory.set(c.category, row);
  }
  const categories = [...byCategory.entries()].sort((a, b) => b[1].credits - a[1].credits);
  const sources = documents.filter((d) => profile.source_document_ids.includes(d.id));

  return (
    <>
      <PageHeader
        title="Academic profile"
        description={`Version ${profile.version}, saved ${formatDate(profile.created_at)}. Only data you confirmed is here.`}
        actions={
          <Button nativeButton={false} render={<Link href="/documents/profile/edit" />}>
            <PencilIcon />
            Edit
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Degree</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Item label="Degree" value={profile.degree_name} />
            <Item label="University" value={[profile.university_name, profile.university_country].filter(Boolean).join(", ") || null} />
            <Item label="Duration" value={profile.degree_duration_years ? `${profile.degree_duration_years} years` : null} />
            <Item
              label={profile.graduation_status === "EXPECTED" ? "Expected graduation" : "Graduation"}
              value={profile.graduation_date ? formatDate(profile.graduation_date) : profile.graduation_status === "EXPECTED" ? "Expected" : null}
            />
            <Item label="CGPA" value={profile.cgpa != null ? `${profile.cgpa}${profile.grading_scale ? ` / ${profile.grading_scale}` : ""}` : null} />
            <Item label="Credit hours" value={creditProgress(profile.completed_credit_hours, profile.total_credit_hours)} />
          </dl>
          {profile.notes ? <p className="mt-4 text-sm text-muted-foreground">{profile.notes}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ECTS</CardTitle>
          <CardDescription>Admissions in Europe count credits in ECTS. Your transcript uses credit hours.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {profile.ects_stated != null ? (
            <p>
              <span className="font-medium">{profile.ects_stated} ECTS</span>, stated in: {profile.ects_stated_source}.
            </p>
          ) : null}
          {estimate ? (
            <div className="rounded-lg border border-dashed p-3">
              <p className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Estimate, not verified</Badge>
                <span className="font-medium">≈ {estimate.totalEcts} ECTS</span>
                <span className="text-muted-foreground">for the full degree ({estimate.perCreditHour} ECTS per credit hour)</span>
              </p>
              {completedEcts != null && profile.completed_credit_hours !== profile.total_credit_hours ? (
                <p className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-medium">≈ {completedEcts} ECTS</span>
                  <span className="text-muted-foreground">completed so far ({profile.completed_credit_hours} credit hours)</span>
                </p>
              ) : null}
              <p className="mt-1.5 text-xs text-muted-foreground">
                Method: {ECTS_SOURCE.rule} (
                <a href={ECTS_SOURCE.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  {ECTS_SOURCE.title}
                </a>
                ), so {estimate.inputs.years} years = {estimate.totalEcts} ECTS over the degree&rsquo;s {estimate.inputs.totalCreditHours} credit hours. Universities may
                convert differently; eligibility checks treat this as &ldquo;requires verification&rdquo;.
              </p>
            </div>
          ) : profile.ects_stated == null ? (
            <p className="text-muted-foreground">Add the degree duration and the credit hours the degree requires to see an ECTS estimate.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Credits by subject</CardTitle>
          <CardDescription>
            {profile.courses.length} courses. Subject requirements (e.g. &ldquo;30 ECTS in mathematics&rdquo;) are checked against these totals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {categories.length ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1.5 font-medium">Subject</th>
                  <th className="py-1.5 text-right font-medium">Courses</th>
                  <th className="py-1.5 text-right font-medium">Credit hours</th>
                  {estimate ? <th className="py-1.5 text-right font-medium">≈ ECTS (estimate)</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y">
                {categories.map(([category, row]) => (
                  <tr key={category}>
                    <td className="py-2">
                      {COURSE_CATEGORY_LABELS[category]}
                      {row.unconfirmed ? (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                          <SparklesIcon className="size-3" aria-hidden />
                          {row.unconfirmed} AI-suggested
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 text-right tabular-nums">{row.courses}</td>
                    <td className="py-2 text-right tabular-nums">{row.credits}</td>
                    {estimate ? <td className="py-2 text-right tabular-nums">{coursesEcts(row.credits, estimate)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">No courses yet.</p>
          )}
          {profile.courses.length ? (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-muted-foreground">All courses</summary>
              <ul className="mt-2 divide-y">
                {profile.courses.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span>
                      {c.code ? <span className="text-muted-foreground">{c.code} · </span> : null}
                      {c.name}
                    </span>
                    <span className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{COURSE_CATEGORY_LABELS[c.category]}</span>
                      {c.category_confirmed ? <CheckIcon className="size-3.5 text-emerald-600" aria-label="Category confirmed" /> : <SparklesIcon className="size-3.5 text-amber-600" aria-label="AI-suggested category" />}
                      <span className="tabular-nums" title={c.theory_credits != null && c.lab_credits != null ? "theory + lab credit hours" : undefined}>
                        {c.theory_credits != null && c.lab_credits != null ? `${c.theory_credits}+${c.lab_credits}` : (c.credits ?? "—")} cr
                      </span>
                      <span className="w-8 text-right">{c.grade ?? "—"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>English proficiency</CardTitle>
        </CardHeader>
        <CardContent>
          {profile.englishTests.length ? (
            <ul className="space-y-2 text-sm">
              {profile.englishTests.map((t) => (
                <li key={t.id}>
                  <span className="font-medium">{ENGLISH_TEST_LABELS[t.test_type]}</span>
                  {t.overall != null ? `: ${t.overall} overall` : ""}
                  {[t.listening, t.reading, t.writing, t.speaking].some((v) => v != null) ? (
                    <span className="text-muted-foreground"> (L {t.listening ?? "—"}, R {t.reading ?? "—"}, W {t.writing ?? "—"}, S {t.speaking ?? "—"})</span>
                  ) : null}
                  {t.test_date ? <span className="text-muted-foreground"> · taken {formatDate(t.test_date)}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No English test yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sources and history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            <span className="text-muted-foreground">From documents: </span>
            {sources.length ? sources.map((d) => d.file_name).join(", ") : "none (entered by hand)"}
          </p>
          <ul className="space-y-1 text-muted-foreground">
            {versions.map((v) => (
              <li key={v.id}>
                Version {v.version} · {formatDate(v.created_at)}
                {v.cgpa != null ? ` · CGPA ${v.cgpa}` : ""}
                {v.is_current ? " · current" : ""}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value ?? "—"}</dd>
    </div>
  );
}

/** "108 of 135 (80%)", or whichever of the two is known. */
function creditProgress(completed: number | null, required: number | null): string | null {
  if (completed != null && required) return `${completed} of ${required} completed (${Math.round((completed / required) * 100)}%)`;
  if (completed != null) return `${completed} completed`;
  if (required != null) return `${required} required`;
  return null;
}
