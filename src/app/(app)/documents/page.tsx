import { FileTextIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "My Documents" };

export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        title="My Documents"
        description="Your academic profile and private documents: transcripts, certificates, CV and language tests."
      />
      <EmptyState
        icon={FileTextIcon}
        title="No documents yet"
        description="Document upload and profile extraction come in a later step."
      />
    </>
  );
}
