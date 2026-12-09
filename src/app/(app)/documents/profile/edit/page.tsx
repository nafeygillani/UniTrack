import { Suspense } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { PageHeader } from "@/components/page-header";
import { profileToForm } from "@/lib/documents/profile-form";
import { getCurrentProfile } from "@/lib/documents/queries";
import { ProfileForm } from "../../profile-form";

export const metadata = { title: "Edit academic profile" };

export default function EditProfilePage() {
  return (
    <>
      <Breadcrumbs items={[{ label: "My Documents", href: "/documents" }, { label: "Academic profile", href: "/documents/profile" }, { label: "Edit" }]} />
      <PageHeader title="Edit academic profile" description="Saving creates a new version; earlier versions are kept." />
      <Suspense fallback={<PageSkeleton />}>
        <Edit />
      </Suspense>
    </>
  );
}

async function Edit() {
  const profile = await getCurrentProfile();
  return <ProfileForm initial={profileToForm(profile)} cancelHref={profile ? "/documents/profile" : "/documents"} />;
}
