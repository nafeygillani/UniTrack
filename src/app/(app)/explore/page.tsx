import { GlobeIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "Explore" };

export default function ExplorePage() {
  return (
    <>
      <PageHeader
        title="Explore"
        description="Browse countries, universities and individual programmes, then add the ones you want to track."
      />
      <EmptyState
        icon={GlobeIcon}
        title="Catalogue not loaded yet"
        description="The Germany and Italy catalogue will appear here once the database is connected."
      />
    </>
  );
}
