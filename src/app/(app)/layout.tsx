import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

// Static shell: no request data is read here, so the sidebar and header
// prerender and load instantly. Per-user data streams in inside each page
// behind <Suspense> (Cache Components is enabled in next.config.ts).
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-1 h-5" />
          <div className="flex-1" />
          <Suspense fallback={<Skeleton className="size-8" />}>
            <NotificationBell />
          </Suspense>
          <ThemeToggle />
          <Suspense fallback={<Skeleton className="h-8 w-32" />}>
            <UserMenu />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 md:p-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
