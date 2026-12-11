import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/routes";
import { recordSignIn } from "@/lib/auth/sign-in-events";
import { createClient } from "@/lib/supabase/server";

/** Magic-link and Google landing: exchanges the one-time code for a session cookie and records the sign-in. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await recordSignIn(data.user.id, request.headers, data.session.access_token);
      return NextResponse.redirect(new URL(next, origin));
    }
    console.error("exchangeCodeForSession failed", { code: error.code, status: error.status });
  }

  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("error", "link_invalid");
  return NextResponse.redirect(loginUrl);
}
