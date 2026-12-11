import { Suspense } from "react";
import Link from "next/link";
import { ShieldIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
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
      <Suspense fallback={null}>
        <AdminSettings />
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

async function AdminSettings() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) return null;
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldIcon className="size-4" />
          Admin
        </CardTitle>
        <CardDescription>Only admins see this section.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" nativeButton={false} render={<Link href="/settings/sign-ins" />}>
          Sign-in activity
        </Button>
      </CardContent>
    </Card>
  );
}
