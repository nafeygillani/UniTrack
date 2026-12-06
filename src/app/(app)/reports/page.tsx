import { SparklesIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "AI Reports" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="AI Reports"
        description="Daily and on-demand admission reports, with the official sources used for each."
      />
      <EmptyState
        icon={SparklesIcon}
        title="No reports yet"
        description="Reports appear here once the research agent has checked your tracked programmes."
      />
    </>
  );
}
