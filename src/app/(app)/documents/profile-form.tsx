"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ProfileField } from "@/lib/documents/extract";
import { COURSE_CATEGORIES, COURSE_CATEGORY_LABELS, ENGLISH_TEST_LABELS, ENGLISH_TEST_TYPES, type CourseCategory, type EnglishTestType } from "@/lib/documents/kinds";
import { newKey, parseCredits, type FormCourse, type FormEnglishTest, type FormNotes, type ProfileFormValues } from "@/lib/documents/profile-form";
import { cn } from "@/lib/utils";
import { dismissDraft } from "./actions";
import { saveProfile } from "./profile-actions";

const nativeSelect =
  "h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

type Props = {
  initial: ProfileFormValues;
  notes?: FormNotes;
  /** Review mode: the document whose draft is being reviewed. */
  documentId?: string;
  cancelHref: string;
};

export function ProfileForm({ initial, notes = {}, documentId, cancelHref }: Props) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const setCourse = (key: string, patch: Partial<FormCourse>) =>
    setValues((v) => ({ ...v, courses: v.courses.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  const setTest = (key: string, patch: Partial<FormEnglishTest>) =>
    setValues((v) => ({ ...v, englishTests: v.englishTests.map((t) => (t.key === key ? { ...t, ...patch } : t)) }));

  const unconfirmed = values.courses.filter((c) => !c.categoryConfirmed).length;
  const totalCredits = values.courses.reduce((sum, c) => sum + (parseCredits(c.credits)?.credits ?? 0), 0);

  function save() {
    startTransition(async () => {
      const result = await saveProfile(values);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Profile saved as a new version.");
      router.push("/documents/profile");
    });
  }

  function dismiss() {
    if (!documentId) return;
    startTransition(async () => {
      const result = await dismissDraft(documentId);
      if (!result.ok) toast.error(result.message);
      else router.push("/documents");
    });
  }

  const text = (field: ProfileField | "ects_stated_source", label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={field} note={notes[field as ProfileField]}>
      <Input id={field} value={values[field]} onChange={(e) => set(field, e.target.value)} {...props} />
    </Field>
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Degree</CardTitle>
          <CardDescription>Everything you save here is treated as confirmed by you.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {text("degree_name", "Degree", { placeholder: "e.g. BS Computer Science" })}
          {text("university_name", "University")}
          {text("university_country", "Country of the university")}
          {text("degree_duration_years", "Duration (years)", { inputMode: "decimal" })}
          <Field label="Status" htmlFor="graduation_status" note={notes.graduation_status}>
            <select id="graduation_status" className={nativeSelect} value={values.graduation_status} onChange={(e) => set("graduation_status", e.target.value as ProfileFormValues["graduation_status"])}>
              <option value="">Not set</option>
              <option value="GRADUATED">Graduated</option>
              <option value="EXPECTED">Expected to graduate</option>
            </select>
          </Field>
          {text("graduation_date", values.graduation_status === "EXPECTED" ? "Expected graduation date" : "Graduation date", { type: "date" })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Grades and credits</CardTitle>
          <CardDescription>Credit hours as on your transcript. If your degree is still in progress, the required total comes from your degree plan or prospectus. Only enter an ECTS total if a document states one; otherwise the profile shows a labelled estimate.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          {text("cgpa", "CGPA", { inputMode: "decimal" })}
          {text("grading_scale", "Out of (scale)", { inputMode: "decimal", placeholder: "e.g. 4" })}
          {text("total_credit_hours", "Credit hours the degree requires", { inputMode: "decimal", placeholder: "e.g. 135" })}
          <div className="space-y-1">
            {text("completed_credit_hours", "Credit hours completed so far", { inputMode: "decimal", placeholder: "e.g. 108" })}
            {totalCredits > 0 && values.completed_credit_hours !== String(totalCredits) ? (
              <button type="button" className="text-xs text-primary underline underline-offset-4" onClick={() => set("completed_credit_hours", String(totalCredits))}>
                Use the courses below: {totalCredits}
              </button>
            ) : null}
          </div>
          {text("ects_stated", "ECTS total stated in a document", { inputMode: "decimal" })}
          <div className="md:col-span-2">{text("ects_stated_source", "Which document states it")}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Courses <span className="text-sm font-normal text-muted-foreground">{values.courses.length} courses · {totalCredits} credit hours</span>
          </CardTitle>
          <CardDescription>
            Categories are AI suggestions until you confirm them. They decide how your credits count towards subject requirements (e.g. &ldquo;30 ECTS in
            mathematics&rdquo;).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {values.courses.length ? (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 font-medium">Code</th>
                    <th className="px-2 py-2 font-medium">Course</th>
                    <th className="w-24 px-2 py-2 font-medium" title="Total, or theory+lab such as 3+1">Credits</th>
                    <th className="w-20 px-2 py-2 font-medium">Grade</th>
                    <th className="w-64 px-2 py-2 font-medium">Category</th>
                    <th className="w-24 px-2 py-2 font-medium">Confirmed</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {values.courses.map((c) => (
                    <tr key={c.key} className={cn(c.found === false && "bg-amber-500/5")}>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Course code" value={c.code} onChange={(e) => setCourse(c.key, { code: e.target.value })} className="h-8" />
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Course name" value={c.name} onChange={(e) => setCourse(c.key, { name: e.target.value })} className="h-8" />
                        {c.found === false ? <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">Name not found in the document: check it.</p> : null}
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Credits, total or theory+lab" placeholder="3+1" value={c.credits} onChange={(e) => setCourse(c.key, { credits: e.target.value })} className="h-8" />
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Grade" value={c.grade} onChange={(e) => setCourse(c.key, { grade: e.target.value })} className="h-8" />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          aria-label="Category"
                          className={nativeSelect}
                          value={c.category}
                          onChange={(e) => setCourse(c.key, { category: e.target.value as CourseCategory, categoryConfirmed: true })}
                        >
                          {COURSE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {COURSE_CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <label className="flex items-center gap-1.5 text-xs">
                          <input type="checkbox" className="size-4 accent-primary" checked={c.categoryConfirmed} onChange={(e) => setCourse(c.key, { categoryConfirmed: e.target.checked })} />
                          {c.categoryConfirmed ? "Yes" : "AI guess"}
                        </label>
                      </td>
                      <td className="px-1 py-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${c.name || "course"}`}
                          onClick={() => setValues((v) => ({ ...v, courses: v.courses.filter((x) => x.key !== c.key) }))}
                        >
                          <Trash2Icon />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No courses. Upload your transcript, or add them by hand.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setValues((v) => ({
                  ...v,
                  courses: [...v.courses, { key: newKey(), code: "", name: "", term: "", credits: "", grade: "", gradePoints: "", category: "OTHER", categoryConfirmed: true }],
                }))
              }
            >
              <PlusIcon />
              Add course
            </Button>
            {unconfirmed ? (
              <Button variant="outline" size="sm" onClick={() => setValues((v) => ({ ...v, courses: v.courses.map((c) => ({ ...c, categoryConfirmed: true })) }))}>
                <CheckIcon />
                I&apos;ve checked all {unconfirmed} categories
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>English proficiency</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {values.englishTests.map((t) => (
            <div key={t.key} className="grid gap-3 rounded-lg border p-3 md:grid-cols-4">
              <Field label="Test" htmlFor={`${t.key}-type`}>
                <select id={`${t.key}-type`} className={nativeSelect} value={t.testType} onChange={(e) => setTest(t.key, { testType: e.target.value as EnglishTestType })}>
                  {ENGLISH_TEST_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {ENGLISH_TEST_LABELS[type]}
                    </option>
                  ))}
                </select>
              </Field>
              {(["overall", "listening", "reading", "writing", "speaking"] as const).map((part) => (
                <Field key={part} label={part[0].toUpperCase() + part.slice(1)} htmlFor={`${t.key}-${part}`}>
                  <Input id={`${t.key}-${part}`} inputMode="decimal" value={t[part]} onChange={(e) => setTest(t.key, { [part]: e.target.value })} />
                </Field>
              ))}
              <Field label="Test date" htmlFor={`${t.key}-date`}>
                <Input id={`${t.key}-date`} type="date" value={t.testDate} onChange={(e) => setTest(t.key, { testDate: e.target.value })} />
              </Field>
              <Field label="Reference / TRF no." htmlFor={`${t.key}-ref`}>
                <Input id={`${t.key}-ref`} value={t.reference} onChange={(e) => setTest(t.key, { reference: e.target.value })} />
              </Field>
              <div className="flex items-end justify-between gap-2 md:col-span-4">
                {t.verified === false ? (
                  <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                    <TriangleAlertIcon className="size-3.5" aria-hidden /> The overall score was not found in the document: check it.
                  </p>
                ) : (
                  <span />
                )}
                <Button variant="ghost" size="sm" onClick={() => setValues((v) => ({ ...v, englishTests: v.englishTests.filter((x) => x.key !== t.key) }))}>
                  <Trash2Icon />
                  Remove
                </Button>
              </div>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setValues((v) => ({
                ...v,
                englishTests: [...v.englishTests, { key: newKey(), testType: "IELTS", overall: "", listening: "", reading: "", writing: "", speaking: "", testDate: "", reference: "", sourceDocumentId: null }],
              }))
            }
          >
            <PlusIcon />
            Add English test
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-1.5">
          <Label htmlFor="notes">Notes (optional)</Label>
          <Textarea id="notes" value={values.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} placeholder="Anything an evaluation should know, e.g. a pending final semester." />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {documentId ? (
          <Button variant="ghost" onClick={dismiss} disabled={pending}>
            Dismiss this draft
          </Button>
        ) : null}
        <Button variant="outline" nativeButton={false} render={<Link href={cancelHref} />}>
          Cancel
        </Button>
        <Button onClick={save} disabled={pending}>
          {pending ? "Saving…" : documentId ? "Confirm and save to profile" : "Save profile"}
        </Button>
      </div>
    </div>
  );
}

function Field({ label, htmlFor, note, children }: { label: string; htmlFor: string; note?: FormNotes[ProfileField]; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {note ? (
        note.verified ? (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">
            From the document: &ldquo;{note.quote}&rdquo;
            {note.previous ? <span className="text-muted-foreground"> · was {note.previous}</span> : null}
          </p>
        ) : (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            AI value not found in the document: check it.
            {note.previous ? <span className="text-muted-foreground"> · was {note.previous}</span> : null}
          </p>
        )
      ) : null}
    </div>
  );
}
