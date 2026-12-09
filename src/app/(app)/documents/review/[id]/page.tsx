import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { InfoIcon, TriangleAlertIcon } from "lucide-react";
import { z } from "zod";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageSkeleton } from "@/components/catalogue-skeletons";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/current-user";
import { DOCUMENT_KIND_LABELS } from "@/lib/documents/kinds";
import { applyDraft, profileToForm } from "@/lib/documents/profile-form";
import { getCurrentProfile, getDocumentForReview } from "@/lib/documents/queries";
import { normalizeForMatch } from "@/lib/research/quote";
import { ProfileForm } from "../../profile-form";

export const metadata = { title: "Review document" };

export default function ReviewPage({ params }: PageProps<"/documents/review/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ id }) => (
        <Review id={id} />
      ))}
    </Suspense>
  );
}

async function Review({ id }: { id: string }) {
  if (!z.uuid().safeParse(id).success) notFound();
  const [doc, profile, user] = await Promise.all([getDocumentForReview(id), getCurrentProfile(), getCurrentUser()]);
  if (!doc) notFound();
  if (doc.extraction_status !== "READY" || !doc.extracted) redirect("/documents");
  const draft = doc.extracted;

  const { values, notes } = applyDraft(profileToForm(profile), draft, doc.id);
  const holder = draft.holderName?.value ? String(draft.holderName.value) : null;
  const nameMismatch = holder && user?.fullName && !sameName(holder, user.fullName);
  const found = Object.keys(draft.profile).length + draft.courses.length + draft.englishTests.length;

  return (
    <>
      <Breadcrumbs items={[{ label: "My Documents", href: "/documents" }, { label: `Review: ${doc.file_name}` }]} />
      <PageHeader
        title="Review what the AI found"
        description={`${DOCUMENT_KIND_LABELS[doc.kind]} · ${doc.file_name} · ${draft.pageCount} page${draft.pageCount === 1 ? "" : "s"}, read ${draft.method === "OCR" ? "by OCR (scan or photo)" : "from the PDF's text"}.`}
      />
      <Card>
        <CardContent className="space-y-2 text-sm">
          <p className="flex items-start gap-2">
            <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              Values from this document are filled in below{profile ? " over your current profile" : ""}. Green means the value was found in the document;
              amber means check it against the document. Nothing is saved until you confirm.
            </span>
          </p>
          {found === 0 ? <Warning>The AI found no profile data in this document. You can still fill the form by hand, or dismiss the draft.</Warning> : null}
          {nameMismatch ? (
            <Warning>
              The name on this document (&ldquo;{holder}&rdquo;) doesn&apos;t match your account name (&ldquo;{user.fullName}&rdquo;). Make sure it&apos;s your document.
            </Warning>
          ) : null}
          {draft.truncated ? <Warning>The document was very long; only its first part was read. Check that all courses are listed.</Warning> : null}
          {draft.notes.map((note, i) => (
            <Warning key={i}>AI note: {note}</Warning>
          ))}
        </CardContent>
      </Card>
      <ProfileForm initial={values} notes={notes} documentId={doc.id} cancelHref="/documents" />
    </>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-amber-700 dark:text-amber-400">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Same person if every word of the shorter name appears in the longer one (order and extra names ignored). */
function sameName(a: string, b: string): boolean {
  const words = (s: string) => normalizeForMatch(s).split(/[^\p{L}]+/u).filter((w) => w.length > 1);
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length);
  return short.length > 0 && short.every((w) => long.includes(w));
}
