import { Suspense } from "react";
import Link from "next/link";
import { SparklesIcon } from "lucide-react";
import { CardGridSkeleton } from "@/components/catalogue-skeletons";
import { JobStatusBadge } from "@/components/job-status-badge";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/catalogue/facts";
import { getReportScopes, listReports, type ReportKind } from "@/lib/reports/queries";
import { NewReportDialog } from "./new-report-dialog";

export const metadata = { title: "AI Reports" };

const KIND_LABELS: Record<ReportKind, string> = {
  DAILY: "Daily",
  TRACKER: "Tracked programmes",
  COUNTRY: "Country",
  UNIVERSITY: "University",
  PROGRAMME: "Programme",
};

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="AI Reports"
        description="A daily report whenever your tracked programmes change, and reports on demand. Every fact comes from an official page; only the short summary is AI-written."
        actions={
          <Suspense fallback={<Button disabled>New report</Button>}>
            <NewReport />
          </Suspense>
        }
      />
      <Suspense fallback={<CardGridSkeleton count={3} />}>
        <ReportList />
      </Suspense>
    </>
  );
}

async function NewReport() {
  return <NewReportDialog scopes={await getReportScopes()} />;
}

async function ReportList() {
  const reports = await listReports();
  if (reports.length === 0) {
    return (
      <EmptyState
        icon={SparklesIcon}
        title="No reports yet"
        description="A daily report appears here when a programme you track changes. You can also create one now."
      />
    );
  }
  return (
    <div className="grid gap-3">
      {reports.map((r) => (
        <Link
          key={r.id}
          href={`/reports/${r.id}`}
          className="group rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card className="transition-colors group-hover:bg-muted/50">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {r.title}
                <Badge variant="outline">{KIND_LABELS[r.kind]}</Badge>
                {r.status === "COMPLETED" ? null : <JobStatusBadge status={r.status} />}
              </CardTitle>
              <CardDescription className="space-y-1">
                <span className="block">{formatDate(r.completed_at ?? r.created_at)}</span>
                {r.status === "FAILED" && r.error ? <span className="block text-red-700 dark:text-red-400">{r.error}</span> : null}
                {r.summary ? <span className="line-clamp-2 block">{r.summary.replace(/^- /gm, "").split("\n")[0]}</span> : null}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
      ))}
    </div>
  );
}
