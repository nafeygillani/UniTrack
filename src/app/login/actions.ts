"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

export type MagicLinkState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string };

const schema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  next: z.string().optional(),
});

async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  if (!host) throw new Error("Cannot determine request host");
  return `${proto}://${host}`;
}

export async function sendMagicLink(
  _prev: MagicLinkState,
  formData: FormData,
): Promise<MagicLinkState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { email, next } = parsed.data;
  const callback = new URL("/auth/callback", await requestOrigin());
  callback.searchParams.set("next", safeNextPath(next));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: callback.toString(), shouldCreateUser: true },
  });

  if (error) {
    const message =
      error.status === 429
        ? "Too many sign-in emails were requested. Please wait a few minutes and try again."
        : "We couldn't send the sign-in email. Please try again.";
    console.error("signInWithOtp failed", { status: error.status, code: error.code });
    return { status: "error", message };
  }

  return { status: "sent", email };
}

/** Starts Google sign-in: Supabase sends the user to Google and back to /auth/callback. */
export async function signInWithGoogle(formData: FormData): Promise<void> {
  const next = safeNextPath(typeof formData.get("next") === "string" ? (formData.get("next") as string) : undefined);
  const callback = new URL("/auth/callback", await requestOrigin());
  callback.searchParams.set("next", next);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback.toString() } });
  if (error || !data.url) {
    console.error("signInWithOAuth failed", { status: error?.status, code: error?.code });
    redirect(`/login?error=google_failed&next=${encodeURIComponent(next)}`);
  }
  redirect(data.url);
}
