"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setTrackingStatus } from "@/app/(app)/tracker/actions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const STATUS_ITEMS = {
  TRACKING: "Tracking",
  APPLIED: "Applied",
  ARCHIVED: "Archived",
} as const;

type Status = keyof typeof STATUS_ITEMS;

export function TrackingStatusSelect({
  programmeId,
  programmeName,
  status,
}: {
  programmeId: string;
  programmeName: string;
  status: Status;
}) {
  const [, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(status);

  return (
    <Select
      items={STATUS_ITEMS}
      value={optimistic}
      onValueChange={(value) => {
        if (!value || value === optimistic) return;
        startTransition(async () => {
          setOptimistic(value);
          const result = await setTrackingStatus(programmeId, value);
          if (!result.ok) toast.error(result.message);
        });
      }}
    >
      <SelectTrigger size="sm" className="w-28" aria-label={`Status for ${programmeName}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(STATUS_ITEMS) as Status[]).map((key) => (
          <SelectItem key={key} value={key}>
            {STATUS_ITEMS[key]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
