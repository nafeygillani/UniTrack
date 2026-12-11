/**
 * Visitor details for sign-in activity. Pure helpers, no I/O.
 */

/**
 * The visitor's IP as forwarded by the host. Vercel sets x-real-ip and puts the
 * client first in x-forwarded-for; with neither (local dev) there is none.
 */
export function clientIp(headers: Headers): string | null {
  const candidates = [headers.get("x-real-ip"), headers.get("x-forwarded-for")?.split(",")[0]];
  for (const raw of candidates) {
    const ip = raw?.trim();
    if (ip && ip.length <= 64) return ip;
  }
  return null;
}

/** "Chrome on Windows", "Safari on iPhone"… from a user-agent string; null when it says nothing useful. */
export function describeUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const browser =
    /EdgA?\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser\//.test(ua) ? "Samsung Internet"
    : /Firefox\/|FxiOS\//.test(ua) ? "Firefox"
    : /Chrome\/|CriOS\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : null;
  const device =
    /iPhone/.test(ua) ? "iPhone"
    : /iPad/.test(ua) ? "iPad"
    : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Linux/.test(ua) ? "Linux"
    : null;
  if (browser && device) return `${browser} on ${device}`;
  return browser ?? device;
}

export type SignInMethod = "google" | "email";

/** How the session was created, from the access token's amr claim (read, not verified: it comes straight from Supabase). */
export function signInMethod(accessToken: string | null | undefined): SignInMethod | null {
  const payload = accessToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { amr?: { method?: string }[] };
    // Most recent method first in Supabase tokens; take the first one we recognise.
    for (const entry of claims.amr ?? []) {
      if (entry.method === "oauth") return "google";
      if (entry.method === "otp" || entry.method === "magiclink") return "email";
    }
  } catch {
    // Malformed token: method unknown.
  }
  return null;
}

export const SIGN_IN_METHOD_LABELS: Record<SignInMethod, string> = {
  google: "Google",
  email: "Email link",
};
