import { createClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

/**
 * Service-role client for the research agent outside Next.js (Trigger.dev
 * tasks, CLI scripts). It bypasses Row Level Security, so it must never reach
 * a browser. The Next.js app uses lib/supabase/admin.ts instead.
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set");
  return createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
