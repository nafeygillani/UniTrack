import { getCurrentUser } from "@/lib/auth/current-user";
import { listNotifications } from "@/lib/reports/queries";
import { NotificationMenu } from "./notification-menu";

/** Header bell with the latest notifications. Reads the session: render inside <Suspense>. */
export async function NotificationBell() {
  const user = await getCurrentUser();
  if (!user) return null;
  const { items, unread } = await listNotifications(15);
  return <NotificationMenu items={items} unread={unread} />;
}
