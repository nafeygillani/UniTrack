"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, ExternalLinkIcon, Loader2Icon, SparklesIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEGREE_TYPES, DEGREE_TYPE_LABELS } from "@/lib/catalogue/identify";
import type { CatalogueOptions, ExistingProgramme, ProgrammeDraft } from "@/lib/catalogue/submit";
import { confirmProgramme, previewProgramme, type PreviewState } from "./actions";

const NEW = "__new__";

export function AddProgrammeForm() {
  const [state, formAction, pending] = useActionState(previewProgramme, { kind: "idle" } satisfies PreviewState);
  // A new preview replaces the review form, so keep its key tied to the result.
  const [previewCount, setPreviewCount] = useState(0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Programme page</CardTitle>
          <CardDescription>
            The page of one master&apos;s programme on the university&apos;s website, e.g. its overview or admission page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} onSubmit={() => setPreviewCount((n) => n + 1)} className="flex flex-col gap-3 sm:flex-row">
            <Label htmlFor="url" className="sr-only">
              Programme web address
            </Label>
            <Input
              id="url"
              name="url"
              type="url"
              required
              placeholder="https://www.university.edu/master-artificial-intelligence"
              className="flex-1"
              disabled={pending}
            />
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
              {pending ? "Reading the page…" : "Read page"}
            </Button>
          </form>
          <p aria-live="polite" className="mt-3 text-sm">
            {pending ? (
              <span className="text-muted-foreground">This usually takes 10–30 seconds; slow university sites can take a minute.</span>
            ) : state.kind === "error" ? (
              <span className="text-destructive">{state.message}</span>
            ) : null}
          </p>
        </CardContent>
      </Card>

      {!pending && state.kind === "existing" ? (
        <Card>
          <CardHeader>
            <CardTitle>Already in the catalogue</CardTitle>
            <CardDescription>
              {state.programme.name} at {state.programme.universityName} is already listed.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button nativeButton={false} render={<Link href={state.programme.href} />}>
              Open it <ArrowRightIcon />
            </Button>
          </CardFooter>
        </Card>
      ) : null}

      {!pending && state.kind === "review" ? (
        <ReviewForm key={previewCount} initial={state.draft} options={state.options} pageTitle={state.pageTitle} similar={state.similar} />
      ) : null}
    </div>
  );
}

function ReviewForm({
  initial,
  options,
  pageTitle,
  similar,
}: {
  initial: ProgrammeDraft;
  options: CatalogueOptions;
  pageTitle: string;
  similar: ExistingProgramme[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ProgrammeDraft, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const knownCountry = options.countries.find((c) => c.isoCode === draft.countryIso);
  const [newCountry, setNewCountry] = useState(!knownCountry);
  const universitiesInCountry = options.universities.filter((u) => u.countryIso === draft.countryIso);

  function set<K extends keyof ProgrammeDraft>(key: K, value: ProgrammeDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function chooseCountry(value: string) {
    if (value === NEW) {
      setNewCountry(true);
      setDraft((d) => ({ ...d, countryIso: "", countryName: "", universityId: "" }));
      return;
    }
    const country = options.countries.find((c) => c.isoCode === value);
    setNewCountry(false);
    setDraft((d) => ({ ...d, countryIso: value, countryName: country?.name ?? "", universityId: "" }));
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    startSaving(async () => {
      const result = await confirmProgramme(draft);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setMessage(result.message);
        return;
      }
      toast.success(`Added ${draft.programmeName}`, {
        description: result.researchStarted
          ? "You're tracking it. The research agent is reading its pages now; facts appear in a few minutes."
          : "You're tracking it. Its pages will be read in the next daily research run.",
      });
      router.push(result.href);
    });
  }

  const countryItems: Record<string, string> = Object.fromEntries([
    ...options.countries.map((c) => [c.isoCode, c.name]),
    [NEW, "Another country…"],
  ]);
  const universityItems: Record<string, string> = Object.fromEntries([
    ...universitiesInCountry.map((u) => [u.id, u.name]),
    [NEW, "A university not listed yet…"],
  ]);
  const degreeItems: Record<string, string> = Object.fromEntries(DEGREE_TYPES.map((t) => [t, DEGREE_TYPE_LABELS[t]]));
  const englishItems = { yes: "Yes, entirely in English", no: "No, partly in another language", unknown: "Not stated" };

  return (
    <form onSubmit={save}>
      <Card>
        <CardHeader>
          <CardTitle>Check the details</CardTitle>
          <CardDescription>
            Read from{" "}
            <a href={draft.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">
              {pageTitle || draft.url}
              <ExternalLinkIcon className="size-3" aria-hidden />
            </a>
            . Correct anything that&apos;s wrong, then add it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-8">
          {similar.length > 0 ? (
            <div role="note" className="flex gap-3 rounded-lg border border-amber-600/30 bg-amber-500/10 p-3 text-sm">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
              <div className="space-y-1">
                <p className="font-medium">This university already has a programme with this name:</p>
                <ul className="list-disc pl-4">
                  {similar.map((p) => (
                    <li key={p.href}>
                      <Link href={p.href} className="underline underline-offset-4">
                        {p.name}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground">
                  If it&apos;s the same programme, open it and track it there instead. Add this one only if it&apos;s a different programme or track.
                </p>
              </div>
            </div>
          ) : null}
          <fieldset className="grid gap-4 sm:grid-cols-2" disabled={saving}>
            <legend className="mb-3 text-sm font-semibold">Programme</legend>
            <Field label="Name" error={errors.programmeName} className="sm:col-span-2">
              <Input id="programmeName" value={draft.programmeName} onChange={(e) => set("programmeName", e.target.value)} required />
            </Field>
            <Field label="Degree as written" hint="e.g. MSc, Laurea Magistrale" error={errors.degreeClass}>
              <Input id="degreeClass" value={draft.degreeClass} onChange={(e) => set("degreeClass", e.target.value)} />
            </Field>
            <Field label="Kind of degree" htmlFor="degreeType" error={errors.degreeType}>
              <Select items={degreeItems} value={draft.degreeType} onValueChange={(v) => v && set("degreeType", v as ProgrammeDraft["degreeType"])}>
                <SelectTrigger id="degreeType" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DEGREE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {DEGREE_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Teaching language" error={errors.language}>
              <Input id="language" value={draft.language} onChange={(e) => set("language", e.target.value)} required />
            </Field>
            <Field label="Taught entirely in English?" htmlFor="isFullyEnglish" error={errors.isFullyEnglish}>
              <Select
                items={englishItems}
                value={draft.isFullyEnglish}
                onValueChange={(v) => v && set("isFullyEnglish", v as ProgrammeDraft["isFullyEnglish"])}
              >
                <SelectTrigger id="isFullyEnglish" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(englishItems) as (keyof typeof englishItems)[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {englishItems[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="ECTS credits" error={errors.ectsTotal}>
              <Input id="ectsTotal" inputMode="numeric" value={draft.ectsTotal} onChange={(e) => set("ectsTotal", e.target.value)} />
            </Field>
            <Field label="Duration" hint="e.g. 2 years" error={errors.durationText}>
              <Input id="durationText" value={draft.durationText} onChange={(e) => set("durationText", e.target.value)} />
            </Field>
            <Field label="Subject areas" hint="Separated by commas" error={errors.fields} className="sm:col-span-2">
              <Input id="fields" value={draft.fields} onChange={(e) => set("fields", e.target.value)} />
            </Field>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2" disabled={saving}>
            <legend className="mb-3 text-sm font-semibold">University</legend>
            <Field label="Country" htmlFor="country" error={errors.countryIso}>
              <Select items={countryItems} value={newCountry ? NEW : draft.countryIso || null} onValueChange={(v) => v && chooseCountry(v)}>
                <SelectTrigger id="country" className="w-full">
                  <SelectValue placeholder="Choose a country" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(countryItems).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {newCountry ? (
              <div className="grid grid-cols-[6rem_1fr] gap-3">
                <Field label="Code" hint="e.g. NL" error={errors.countryIso}>
                  <Input
                    id="countryIso"
                    maxLength={2}
                    value={draft.countryIso}
                    onChange={(e) => set("countryIso", e.target.value.toUpperCase())}
                    required
                  />
                </Field>
                <Field label="Country name" error={errors.countryName}>
                  <Input id="countryName" value={draft.countryName} onChange={(e) => set("countryName", e.target.value)} required />
                </Field>
              </div>
            ) : (
              <div />
            )}

            <Field label="University" htmlFor="university" error={errors.universityId} className="sm:col-span-2">
              <Select
                items={universityItems}
                value={draft.universityId || NEW}
                onValueChange={(v) => v && set("universityId", v === NEW ? "" : v)}
              >
                <SelectTrigger id="university" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(universityItems).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            {draft.universityId === "" ? (
              <>
                <p className="text-sm text-muted-foreground sm:col-span-2">
                  {newCountry ? "This university and country are" : "This university is"} not in the catalogue yet. They&apos;ll be
                  added as unverified, for an admin to check.
                </p>
                <Field label="University name" error={errors.universityName} className="sm:col-span-2">
                  <Input id="universityName" value={draft.universityName} onChange={(e) => set("universityName", e.target.value)} required />
                </Field>
                <Field label="Short name" hint="e.g. TU Delft" error={errors.universityShortName}>
                  <Input id="universityShortName" value={draft.universityShortName} onChange={(e) => set("universityShortName", e.target.value)} />
                </Field>
                <Field label="City" error={errors.universityCity}>
                  <Input id="universityCity" value={draft.universityCity} onChange={(e) => set("universityCity", e.target.value)} />
                </Field>
                <Field label="Website" error={errors.universityWebsite} className="sm:col-span-2">
                  <Input id="universityWebsite" type="url" value={draft.universityWebsite} onChange={(e) => set("universityWebsite", e.target.value)} />
                </Field>
              </>
            ) : null}
          </fieldset>
        </CardContent>
        <CardFooter className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-destructive">
            {message}
          </p>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2Icon className="animate-spin" /> : null}
            {saving ? "Adding…" : "Add and track"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactElement<{ id?: string }>;
}) {
  const id = htmlFor ?? children.props.id;
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>
        {label}
        {hint ? <span className="font-normal text-muted-foreground">{hint}</span> : null}
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
