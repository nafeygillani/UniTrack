"use client";

import { useTransition } from "react";
import { RefreshCwIcon, ScaleIcon } from "lucide-react";
import { toast } from "sonner";
import { requestEligibility } from "@/app/(app)/tracker/actions";
import { Button } from "@/components/ui/button";

export function EligibilityCheckButton({ programmeId, again }: { programmeId: string; again: boolean }) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant={again ? "outline" : "default"}
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await requestEligibility(programmeId);
          if (!result.ok) toast.error(result.message);
        })
      }
    >
      {again ? <RefreshCwIcon className={isPending ? "animate-spin" : undefined} /> : <ScaleIcon />}
      {again ? "Check again" : "Check my eligibility"}
    </Button>
  );
}
