import { ListChecksIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "My Tracker" };

export default function TrackerPage() {
  return (
    <>
      <PageHeader
        title="My Tracker"
        description="Every programme you track, with its intake, deadline, admission status and eligibility."
      />
      <EmptyState
        icon={ListChecksIcon}
        title="Nothing tracked yet"
        description="Add programmes from Explore to see their deadlines and requirements here."
      />
    </>
  );
}
