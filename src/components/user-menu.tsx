import { LogOutIcon, ShieldIcon } from "lucide-react";
import { signOut } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/current-user";

/** Header account area. Reads the session, so render it inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;

  return (
    <div className="flex items-center gap-2">
      {user.isAdmin ? (
        <span
          className="hidden items-center gap-1 rounded-md border px-2 py-0.5 text-xs text-muted-foreground sm:inline-flex"
          title="Admin"
        >
          <ShieldIcon className="size-3" />
          Admin
        </span>
      ) : null}
      <span className="hidden max-w-48 truncate text-sm text-muted-foreground md:inline" title={user.email ?? ""}>
        {user.fullName ?? user.email}
      </span>
      <form action={signOut}>
        <Button type="submit" variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
          <LogOutIcon />
        </Button>
      </form>
    </div>
  );
}
