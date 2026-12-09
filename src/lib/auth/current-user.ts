import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
  fullName: string | null;
  isAdmin: boolean;
  emailNotifications: boolean;
};

/**
 * The signed-in user with their profile, or null. Deduplicated per request.
 * Must be called inside a <Suspense> boundary (it reads request cookies).
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("email, full_name, role, email_notifications")
    .eq("id", userId)
    .maybeSingle();

  return {
    id: userId,
    email: profile?.email ?? (claimsData.claims.email as string | undefined) ?? null,
    fullName: profile?.full_name ?? null,
    isAdmin: profile?.role === "admin",
    emailNotifications: profile?.email_notifications ?? true,
  };
});
