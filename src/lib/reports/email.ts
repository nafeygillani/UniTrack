/**
 * Email delivery through Resend's HTTP API: one digest per user and job run
 * (the daily run), listing the new alerts, reminders and the daily report.
 * Without RESEND_API_KEY nothing is sent. Users can turn email off in Settings.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";
import type { CreatedNotification } from "./jobs";

type Db = SupabaseClient<Database>;

export type EmailConfig = {
  apiKey: string;
  /** e.g. "UniTrack <onboarding@resend.dev>" (Resend's test sender, which only reaches the account owner). */
  from: string;
  /** Absolute base for links, e.g. "http://localhost:3000". */
  appUrl: string;
};

export type Email = { subject: string; html: string; text: string };

/** Provider errors can quote email addresses (e.g. the Resend account owner's); never store or log them. */
export const redactEmails = (text: string) => text.replace(/[^\s()<>@,;:"']+@[^\s()<>@,;:"']+\.[a-z]{2,}/gi, "[email]");

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const SECTIONS = [
  { kind: "DEADLINE", heading: "Deadlines coming up" },
  { kind: "CHANGE", heading: "Changes on official pages" },
  { kind: "REPORT", heading: "Reports" },
] as const;

type DigestItem = Pick<CreatedNotification, "kind" | "title" | "body" | "href">;

/** Subject and body of one digest email. Pure, unit-tested. */
export function composeDigest(items: DigestItem[], appUrl: string): Email {
  const count = (kind: DigestItem["kind"]) => items.filter((i) => i.kind === kind).length;
  const parts = [
    count("DEADLINE") ? `${count("DEADLINE")} deadline ${count("DEADLINE") === 1 ? "reminder" : "reminders"}` : null,
    count("CHANGE") ? `${count("CHANGE")} ${count("CHANGE") === 1 ? "change" : "changes"}` : null,
  ].filter(Boolean);
  const subject = parts.length ? `UniTrack: ${parts.join(", ")}` : "UniTrack: your daily report";
  const link = (href: string | null) => (href ? new URL(href, appUrl).toString() : null);

  const htmlSections: string[] = [];
  const textSections: string[] = [];
  for (const { kind, heading } of SECTIONS) {
    const group = items.filter((i) => i.kind === kind);
    if (!group.length) continue;
    htmlSections.push(
      `<h2 style="font-size:15px;margin:24px 0 8px">${heading}</h2><ul style="padding-left:18px;margin:0">${group
        .map((i) => {
          const url = link(i.href);
          const title = url ? `<a href="${escape(url)}" style="color:#0f172a">${escape(i.title)}</a>` : escape(i.title);
          return `<li style="margin:0 0 10px"><strong>${title}</strong>${i.body ? `<br><span style="color:#475569">${escape(i.body)}</span>` : ""}</li>`;
        })
        .join("")}</ul>`,
    );
    textSections.push(`${heading}\n${group.map((i) => `- ${i.title}${i.body ? `\n  ${i.body}` : ""}${link(i.href) ? `\n  ${link(i.href)}` : ""}`).join("\n")}`);
  }

  const settings = new URL("/settings", appUrl).toString();
  const footer = "Facts come from official university pages checked by UniTrack's research agent. Always confirm on the official page before you act.";
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:14px;line-height:1.5;color:#0f172a;max-width:600px">${htmlSections.join("")}<p style="color:#64748b;font-size:12px;margin-top:28px">${footer}<br><a href="${escape(settings)}" style="color:#64748b">Turn these emails off</a></p></div>`;
  const text = `${textSections.join("\n\n")}\n\n${footer}\nTurn these emails off: ${settings}`;
  return { subject, html, text };
}

export function emailConfigFromEnv(env: Record<string, string | undefined> = process.env): EmailConfig | null {
  if (!env.RESEND_API_KEY) return null;
  return {
    apiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM || "UniTrack <onboarding@resend.dev>",
    appUrl: env.APP_URL || "http://localhost:3000",
  };
}

async function sendEmail(config: EmailConfig, to: string, email: Email, fetchImpl: typeof fetch): Promise<void> {
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.from, to: [to], subject: email.subject, html: email.html, text: email.text }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Resend HTTP ${response.status}: ${body.message ?? response.statusText}`);
  }
}

/** A JobDeps.deliver that emails each user one digest of their new notifications. */
export function createEmailDelivery(db: Db, config: EmailConfig, log?: (message: string) => void, fetchImpl: typeof fetch = fetch) {
  return async (userId: string, notifications: CreatedNotification[]) => {
    const { data: profile } = await db.from("profiles").select("email, email_notifications").eq("id", userId).maybeSingle();
    if (!profile?.email || !profile.email_notifications) return;
    const ids = notifications.map((n) => n.id);
    try {
      await sendEmail(config, profile.email, composeDigest(notifications, config.appUrl), fetchImpl);
      await db.from("notifications").update({ emailed_at: new Date().toISOString(), email_error: null }).in("id", ids);
    } catch (error) {
      // In-app notifications are already saved; a failed email is recorded, not retried.
      const message = redactEmails(error instanceof Error ? error.message : String(error));
      log?.(`Email to user ${userId} failed: ${message}`);
      await db.from("notifications").update({ email_error: message.slice(0, 500) }).in("id", ids);
    }
  };
}
