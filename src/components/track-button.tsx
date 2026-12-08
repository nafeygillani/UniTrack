"use client";

import { useOptimistic, useTransition } from "react";
import { BookmarkCheckIcon, BookmarkPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { trackProgramme, untrackProgramme } from "@/app/(app)/tracker/actions";
import { Button } from "@/components/ui/button";

export function TrackButton({
  programmeId,
  programmeName,
  tracked,
  size = "sm",
}: {
  programmeId: string;
  programmeName: string;
  tracked: boolean;
  size?: "sm" | "default";
}) {
  const [isPending, startTransition] = useTransition();
  const [optimisticTracked, setOptimisticTracked] = useOptimistic(tracked);

  function toggle() {
    const next = !optimisticTracked;
    startTransition(async () => {
      setOptimisticTracked(next);
      const result = next ? await trackProgramme(programmeId) : await untrackProgramme(programmeId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(next ? `Tracking ${programmeName}` : `Stopped tracking ${programmeName}`);
    });
  }

  return (
    <Button
      type="button"
      size={size}
      variant={optimisticTracked ? "secondary" : "default"}
      onClick={toggle}
      disabled={isPending}
      aria-pressed={optimisticTracked}
      aria-label={optimisticTracked ? `Stop tracking ${programmeName}` : `Track ${programmeName}`}
    >
      {optimisticTracked ? <BookmarkCheckIcon /> : <BookmarkPlusIcon />}
      {optimisticTracked ? "Tracking" : "Track"}
    </Button>
  );
}
