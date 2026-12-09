"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setEmailNotifications } from "./actions";

export function EmailToggle({ enabled }: { enabled: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(enabled);
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-primary"
        checked={optimistic}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.checked;
          startTransition(async () => {
            setOptimistic(next);
            const result = await setEmailNotifications(next);
            if (!result.ok) toast.error(result.message);
          });
        }}
      />
      <span className="space-y-0.5">
        <span className="block text-sm font-medium">Email me a daily digest</span>
        <span className="block text-sm text-muted-foreground">
          Sent after the daily check, only when there is a change alert, a deadline reminder (30, 7 and 1 day before) or a daily report.
        </span>
      </span>
    </label>
  );
}
