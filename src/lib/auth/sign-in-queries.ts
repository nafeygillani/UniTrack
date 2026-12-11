import "server-only";
import { createClient } from "@/lib/supabase/server";
import { describeUserAgent, type SignInMethod } from "./client-info";

export type SignInRow = {
  id: string;
  createdAt: string;
  ip: string | null;
  device: string | null;
  method: SignInMethod | null;
};

export type AccountSignIns = {
  userId: string;
  email: string | null;
  fullName: string | null;
  distinctIps: number;
  events: SignInRow[];
};

/**
 * Recent sign-ins grouped by account, most recently active first. Admin only:
 * RLS returns nothing to other users.
 */
export async function getSignInActivity(limit = 500): Promise<AccountSignIns[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sign_in_events")
    .select("id, ip, user_agent, method, created_at, user:profiles!inner(id, email, full_name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load sign-in activity: ${error.message}`);

  const accounts = new Map<string, AccountSignIns>();
  for (const row of data) {
    let account = accounts.get(row.user.id);
    if (!account) {
      account = { userId: row.user.id, email: row.user.email, fullName: row.user.full_name, distinctIps: 0, events: [] };
      accounts.set(row.user.id, account);
    }
    account.events.push({
      id: row.id,
      createdAt: row.created_at,
      ip: row.ip,
      device: describeUserAgent(row.user_agent),
      method: row.method === "google" || row.method === "email" ? row.method : null,
    });
  }
  for (const account of accounts.values()) {
    account.distinctIps = new Set(account.events.map((e) => e.ip).filter(Boolean)).size;
  }
  return [...accounts.values()];
}
