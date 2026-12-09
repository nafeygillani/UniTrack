import { PageHeader } from "@/components/page-header";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { AddProgrammeForm } from "./add-programme-form";

export const metadata = { title: "Add a programme" };

export default function AddProgrammePage() {
  return (
    <>
      <Breadcrumbs items={[{ label: "Explore", href: "/explore" }, { label: "Add a programme" }]} />
      <PageHeader
        title="Add a programme"
        description="Paste the programme's official page. The agent reads it and suggests the details; you check them before anything is saved. New programmes join the shared catalogue as unverified, and you start tracking them."
      />
      <AddProgrammeForm />
    </>
  );
}
