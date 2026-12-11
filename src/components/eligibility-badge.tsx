import { cn } from "@/lib/utils";
import type { CheckStatus } from "@/lib/eligibility/checks";
import { ELIGIBILITY_DESCRIPTIONS, ELIGIBILITY_LABELS } from "@/lib/eligibility/labels";

const STYLES: Record<CheckStatus, string> = {
  MEETS: "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  LIKELY_MEETS: "border-emerald-600/25 border-dashed bg-transparent text-emerald-700 dark:text-emerald-400",
  REQUIRES_VERIFICATION: "border-amber-600/25 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  INFORMATION_UNAVAILABLE: "border-border bg-muted text-muted-foreground",
  NEEDS_YOUR_INFO: "border-sky-600/25 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  LIKELY_DOES_NOT_MEET: "border-red-600/25 border-dashed bg-transparent text-red-700 dark:text-red-400",
  DOES_NOT_MEET: "border-red-600/25 bg-red-500/10 text-red-700 dark:text-red-400",
  PROCESS_STEP: "border-border bg-transparent text-muted-foreground",
};

const DOTS: Record<CheckStatus, string> = {
  MEETS: "bg-emerald-500",
  LIKELY_MEETS: "bg-emerald-500/60",
  REQUIRES_VERIFICATION: "bg-amber-500",
  INFORMATION_UNAVAILABLE: "bg-muted-foreground/50",
  NEEDS_YOUR_INFO: "bg-sky-500",
  LIKELY_DOES_NOT_MEET: "bg-red-500/60",
  DOES_NOT_MEET: "bg-red-500",
  PROCESS_STEP: "bg-muted-foreground/40",
};

export function EligibilityBadge({ status, className }: { status: CheckStatus; className?: string }) {
  return (
    <span
      title={ELIGIBILITY_DESCRIPTIONS[status]}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        STYLES[status],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[status])} />
      {ELIGIBILITY_LABELS[status]}
    </span>
  );
}
