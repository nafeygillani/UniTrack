import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/current-user";
import { EmailToggle } from "./email-toggle";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Account and notifications." />
      <Suspense fallback={<Skeleton className="h-40 w-full rounded-xl" />}>
        <NotificationSettings />
      </Suspense>
    </>
  );
}

async function NotificationSettings() {
  const user = await getCurrentUser();
  if (!user) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>
          Alerts for your tracked programmes always appear under the bell and on the dashboard.
          {user.email ? ` Emails go to ${user.email}.` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <EmailToggle enabled={user.emailNotifications} />
        <p className="text-xs text-muted-foreground">
          Alerts cover dates being published, changed or confirmed (application opening, non-EU deadline, Universitaly, visa, results)
          and changes to the GPA, English, fee or places requirements, for the intake you are applying to.
        </p>
      </CardContent>
    </Card>
  );
}
