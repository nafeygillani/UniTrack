import { Suspense } from "react";
import Link from "next/link";
import { FileTextIcon, GraduationCapIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RefreshWhilePending } from "@/components/refresh-while-pending";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/current-user";
import { formatDate } from "@/lib/catalogue/facts";
import { DOCUMENT_KIND_LABELS, EXTRACTION_STATUS_LABELS, formatBytes, isExtracted, type ExtractionStatus } from "@/lib/documents/kinds";
import { getCurrentProfile, listDocuments } from "@/lib/documents/queries";
import { cn } from "@/lib/utils";
import { DocumentActions } from "./document-actions";
import { UploadCard } from "./upload-card";

export const metadata = { title: "My Documents" };

export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        title="My Documents"
        description="Your academic profile and private documents: transcripts, certificates, CV and language tests."
      />
      <Suspense fallback={<Skeleton className="h-32 w-full rounded-xl" />}>
        <ProfileSummary />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-40 w-full rounded-xl" />}>
        <Upload />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
        <DocumentList />
      </Suspense>
    </>
  );
}

async function Upload() {
  const user = await getCurrentUser();
  return user ? <UploadCard userId={user.id} /> : null;
}

async function ProfileSummary() {
  const profile = await getCurrentProfile();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GraduationCapIcon className="size-4" aria-hidden />
          Academic profile
        </CardTitle>
        <CardDescription>
          {profile
            ? `Version ${profile.version}, confirmed ${formatDate(profile.created_at)}.`
            : "Not set up yet. Upload your transcript below; you'll review what the AI found before anything is saved."}
        </CardDescription>
      </CardHeader>
      {profile ? (
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
            <SummaryItem label="Degree" value={profile.degree_name} />
            <SummaryItem label="CGPA" value={profile.cgpa != null ? `${profile.cgpa}${profile.grading_scale ? ` / ${profile.grading_scale}` : ""}` : null} />
            <SummaryItem
              label="Credit hours"
              value={
                profile.completed_credit_hours != null && profile.total_credit_hours
                  ? `${profile.completed_credit_hours} / ${profile.total_credit_hours}`
                  : (profile.completed_credit_hours ?? profile.total_credit_hours)?.toString() ?? null
              }
            />
            <SummaryItem label="Courses" value={String(profile.courses.length)} />
          </dl>
          <Button variant="outline" nativeButton={false} render={<Link href="/documents/profile" />}>
            View profile
          </Button>
        </CardContent>
      ) : null}
    </Card>
  );
}

function SummaryItem({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value ?? "—"}</dd>
    </div>
  );
}

const STATUS_STYLES: Partial<Record<ExtractionStatus, string>> = {
  READY: "border-sky-600/25 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  CONFIRMED: "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  FAILED: "border-red-600/25 bg-red-500/10 text-red-700 dark:text-red-400",
};

async function DocumentList() {
  const documents = await listDocuments();
  if (documents.length === 0) {
    return <EmptyState icon={FileTextIcon} title="No documents yet" description="Start with your transcript: it fills most of your profile." />;
  }
  const working = documents.some((d) => d.extraction_status === "QUEUED" || d.extraction_status === "RUNNING");
  return (
    <Card>
      {working ? <RefreshWhilePending intervalMs={4000} /> : null}
      <CardHeader>
        <CardTitle>Documents</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {documents.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 space-y-1">
                <p className="truncate text-sm font-medium">{d.file_name}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{DOCUMENT_KIND_LABELS[d.kind]}</Badge>
                  <span>{formatBytes(d.size_bytes)}</span>
                  <span>{formatDate(d.uploaded_at)}</span>
                  <span className={cn("rounded-md border px-1.5 py-0.5 font-medium", STATUS_STYLES[d.extraction_status] ?? "border-border")}>
                    {EXTRACTION_STATUS_LABELS[d.extraction_status]}
                  </span>
                </div>
                {d.extraction_status === "FAILED" && d.extraction_error ? <p className="text-xs text-red-700 dark:text-red-400">{d.extraction_error}</p> : null}
              </div>
              <DocumentActions id={d.id} fileName={d.file_name} status={d.extraction_status} extractable={isExtracted(d.kind)} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
