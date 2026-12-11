import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SIGN_IN_METHOD_LABELS } from "@/lib/auth/client-info";
import { getCurrentUser } from "@/lib/auth/current-user";
import { SIGN_IN_RETENTION_DAYS } from "@/lib/auth/sign-in-events";
import { getSignInActivity, type AccountSignIns } from "@/lib/auth/sign-in-queries";

export const metadata = { title: "Sign-in activity" };

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function formatTime(iso: string): string {
  return `${timeFormat.format(new Date(iso))} UTC`;
}

export default function SignInsPage() {
  return (
    <>
      <PageHeader
        title="Sign-in activity"
        description={`Each sign-in with the visitor's IP address and browser, kept for ${SIGN_IN_RETENTION_DAYS} days. Only admins can see this page.`}
      />
      <Suspense fallback={<PageSkeleton />}>
        <Activity />
      </Suspense>
    </>
  );
}

async function Activity() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  const accounts = await getSignInActivity();

  if (!accounts.length) {
    return (
      <Card>
        <CardContent className="py-6 text-sm text-muted-foreground">
          No sign-ins recorded yet. Recording started on 11 Dec 2026; each new sign-in appears here.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {accounts.map((account) => (
        <AccountCard key={account.userId} account={account} />
      ))}
      <p className="text-xs text-muted-foreground">
        A sign-in is recorded when someone signs in, not on every visit: staying signed in adds no rows. Recording started on 11 Dec 2026.
      </p>
    </div>
  );
}

function AccountCard({ account }: { account: AccountSignIns }) {
  const name = account.fullName && account.email ? `${account.fullName} · ${account.email}` : (account.fullName ?? account.email ?? "Unknown account");
  const count = account.events.length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="break-all">{name}</CardTitle>
        <CardDescription>
          {count} sign-in{count === 1 ? "" : "s"} from {account.distinctIps} IP address{account.distinctIps === 1 ? "" : "es"} · last{" "}
          {formatTime(account.events[0].createdAt)}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>IP address</TableHead>
              <TableHead>Browser</TableHead>
              <TableHead>Method</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {account.events.map((event) => (
              <TableRow key={event.id}>
                <TableCell className="whitespace-nowrap">{formatTime(event.createdAt)}</TableCell>
                <TableCell className="font-mono text-xs">{event.ip ?? "Not available (local)"}</TableCell>
                <TableCell>{event.device ?? "Unknown"}</TableCell>
                <TableCell>{event.method ? SIGN_IN_METHOD_LABELS[event.method] : "Unknown"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
