import { cn } from "@/lib/utils";
import {
  VERIFICATION_DESCRIPTIONS,
  VERIFICATION_LABELS,
  type VerificationStatus,
} from "@/lib/domain/verification";

const STYLES: Record<VerificationStatus, string> = {
  CONFIRMED:
    "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  ESTIMATED:
    "border-amber-600/25 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  UNANNOUNCED: "border-border bg-muted text-muted-foreground",
  UNVERIFIED:
    "border-orange-600/30 bg-transparent text-orange-700 dark:text-orange-400 border-dashed",
  FAILED_CHECK: "border-red-600/25 bg-red-500/10 text-red-700 dark:text-red-400",
};

const DOTS: Record<VerificationStatus, string> = {
  CONFIRMED: "bg-emerald-500",
  ESTIMATED: "bg-amber-500",
  UNANNOUNCED: "bg-muted-foreground/50",
  UNVERIFIED: "bg-orange-500",
  FAILED_CHECK: "bg-red-500",
};

export function StatusBadge({
  status,
  className,
}: {
  status: VerificationStatus;
  className?: string;
}) {
  return (
    <span
      title={VERIFICATION_DESCRIPTIONS[status]}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        STYLES[status],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[status])} />
      {VERIFICATION_LABELS[status]}
    </span>
  );
}
