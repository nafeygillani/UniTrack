/**
 * Make an existing user an admin (they must have signed in once).
 *   npm run admin:grant -- someone@example.com
 * Uses the server-only secret key from .env.local; nothing is printed except the outcome.
 */
import { createClient } from "@supabase/supabase-js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Usage: npm run admin:grant -- <email>");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local");
  process.exit(1);
}

const supabase = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: profile, error } = await supabase
  .from("profiles")
  .select("id, role")
  .ilike("email", email)
  .maybeSingle();

if (error) {
  console.error("Lookup failed:", error.message);
  process.exit(1);
}
if (!profile) {
  console.error(`No user with that email yet. Sign in once at /login, then rerun.`);
  process.exit(1);
}
if (profile.role === "admin") {
  console.log("Already an admin.");
  process.exit(0);
}

const { error: updateError } = await supabase
  .from("profiles")
  .update({ role: "admin" })
  .eq("id", profile.id);

if (updateError) {
  console.error("Update failed:", updateError.message);
  process.exit(1);
}
console.log("Admin role granted.");
