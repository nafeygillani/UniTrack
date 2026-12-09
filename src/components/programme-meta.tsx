import { Badge } from "@/components/ui/badge";
import { UNVERIFIED_TITLES, UnverifiedBadge } from "@/components/unverified-badge";

/** Compact facts about a programme's identity (not admission data). */
export function ProgrammeMeta({
  degreeClass,
  nationalCode,
  language,
  isFullyEnglish,
  campus,
  status,
  fields,
}: {
  degreeClass: string | null;
  nationalCode: string | null;
  language: string;
  isFullyEnglish: boolean | null;
  campus: string | null;
  status: string;
  fields: string[];
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {degreeClass ? <Badge variant="outline">{degreeClass}</Badge> : null}
        {nationalCode ? <Badge variant="outline">Code {nationalCode}</Badge> : null}
        <Badge variant="outline" title={englishTitle(isFullyEnglish)}>
          {language}
          {isFullyEnglish === false ? " (partly)" : ""}
        </Badge>
        {campus ? <Badge variant="outline">{campus}</Badge> : null}
        {status === "UNVERIFIED" ? <UnverifiedBadge label="Listing not verified" title={UNVERIFIED_TITLES.programme} /> : null}
      </div>
      {fields.length > 0 ? (
        <p className="text-xs text-muted-foreground">{fields.join(" · ")}</p>
      ) : null}
    </div>
  );
}

function englishTitle(isFullyEnglish: boolean | null): string {
  if (isFullyEnglish === true) return "Taught entirely in English";
  if (isFullyEnglish === false) return "Some courses are not taught in English";
  return "Teaching language not yet verified";
}
