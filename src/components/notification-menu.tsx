"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellIcon, CalendarClockIcon, FileTextIcon, RefreshCwIcon } from "lucide-react";
import { markNotificationsRead } from "@/app/(app)/reports/actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { NotificationItem } from "@/lib/reports/queries";
import { cn } from "@/lib/utils";

const ICONS = { CHANGE: RefreshCwIcon, DEADLINE: CalendarClockIcon, REPORT: FileTextIcon } as const;

function ago(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function NotificationMenu({ items, unread }: { items: NotificationItem[]; unread: number }) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  function open(item: NotificationItem) {
    startTransition(async () => {
      if (!item.read_at) await markNotificationsRead([item.id]);
      if (item.href) router.push(item.href);
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} />}
      >
        <BellIcon />
        {unread ? (
          <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-96 max-w-[calc(100vw-2rem)]">
        <div className="flex items-center justify-between px-1.5 py-1">
          <p className="text-xs font-medium text-muted-foreground">Notifications</p>
          {unread ? (
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => startTransition(async () => void (await markNotificationsRead("all")))}
            >
              Mark all read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            Nothing yet. You&apos;ll be told here when a tracked programme changes or a deadline is near.
          </p>
        ) : (
          items.map((item) => {
            const Icon = ICONS[item.kind];
            return (
              <DropdownMenuItem key={item.id} onClick={() => open(item)} className="items-start gap-2.5 py-2">
                <Icon className="mt-0.5 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className={cn("text-sm", !item.read_at && "font-semibold")}>{item.title}</p>
                  {item.body ? <p className="line-clamp-2 text-xs text-muted-foreground">{item.body}</p> : null}
                  <p className="text-xs text-muted-foreground">{ago(item.created_at)}</p>
                </div>
                {item.read_at ? null : <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </DropdownMenuItem>
            );
          })
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
