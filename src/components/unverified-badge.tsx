import { Badge } from "@/components/ui/badge";

/** Dashed orange badge for catalogue entries the research agent has not verified yet. */
export function UnverifiedBadge({ label = "Not verified", title }: { label?: string; title: string }) {
  return (
    <Badge variant="outline" className="border-dashed border-orange-400 text-orange-700 dark:text-orange-300" title={title}>
      {label}
    </Badge>
  );
}

export const UNVERIFIED_TITLES = {
  programme: "The research agent has not yet found this programme named on its own official page.",
  university: "Added by a user. Verified once the research agent finds one of its programmes on the official website.",
  country: "Added by a user. Verified once the research agent finds one of its programmes on an official website.",
} as const;
