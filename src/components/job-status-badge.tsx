import { CheckIcon, CircleAlertIcon, ClockIcon, LoaderIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JobStatus } from "@/lib/reports/queries";

const STYLES: Record<JobStatus, { label: string; className: string; Icon: typeof CheckIcon }> = {
  QUEUED: { label: "Queued", className: "border-border bg-muted text-muted-foreground", Icon: ClockIcon },
  RUNNING: { label: "Running", className: "border-sky-600/25 bg-sky-500/10 text-sky-700 dark:text-sky-400", Icon: LoaderIcon },
  COMPLETED: { label: "Ready", className: "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", Icon: CheckIcon },
  FAILED: { label: "Failed", className: "border-red-600/25 bg-red-500/10 text-red-700 dark:text-red-400", Icon: CircleAlertIcon },
};

/** Status of a background job (report generation). */
export function JobStatusBadge({ status, className }: { status: JobStatus; className?: string }) {
  const { label, className: style, Icon } = STYLES[status];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap", style, className)}>
      <Icon className={cn("size-3", status === "RUNNING" && "animate-spin")} aria-hidden />
      {label}
    </span>
  );
}
