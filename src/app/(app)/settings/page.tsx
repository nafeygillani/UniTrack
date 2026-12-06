import { SettingsIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Account, notifications and appearance." />
      <EmptyState
        icon={SettingsIcon}
        title="Nothing to configure yet"
        description="Account and notification settings arrive with sign-in."
      />
    </>
  );
}
