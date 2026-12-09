import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

const admin: Client = createClient<Database>(url, secret, noSession);
const anon: Client = createClient<Database>(url, publishable, noSession);

const run = randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
let countryId = "";

async function makeUser(label: string): Promise<{ id: string; client: Client }> {
  const email = `rls-${label}-${run}@unitrack.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser returned no user");
  createdUserIds.push(data.user.id);

  const client = createClient<Database>(url, publishable, noSession);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, client };
}

let a: { id: string; client: Client };
let b: { id: string; client: Client };
let programmeId = "";
let cycleId = "";
let sourceId = "";

beforeAll(async () => {
  a = await makeUser("a");
  b = await makeUser("b");

  // Test catalogue rows, written with the service key (as background jobs will).
  const country = await admin
    .from("countries")
    .insert({ iso_code: "ZZ", name: `RLS Test Country ${run}` })
    .select("id")
    .single();
  if (country.error) throw country.error;
  countryId = country.data.id;

  const uni = await admin
    .from("universities")
    .insert({ country_id: countryId, name: `RLS Test University ${run}`, slug: `rls-test-${run}` })
    .select("id")
    .single();
  if (uni.error) throw uni.error;

  const programme = await admin
    .from("programmes")
    .insert({ university_id: uni.data.id, name: "MSc Test", slug: "msc-test" })
    .select("id")
    .single();
  if (programme.error) throw programme.error;
  programmeId = programme.data.id;

  const cycle = await admin
    .from("admission_cycles")
    .insert({ programme_id: programmeId, academic_year: "2027/28", intake_label: "Test intake" })
    .select("id")
    .single();
  if (cycle.error) throw cycle.error;
  cycleId = cycle.data.id;

  const source = await admin
    .from("sources")
    .insert({ programme_id: programmeId, url: "https://example.org/programme" })
    .select("id")
    .single();
  if (source.error) throw source.error;
  sourceId = source.data.id;
});

afterAll(async () => {
  // Deleting the country cascades nothing (restrict), so remove children first.
  if (countryId) {
    const { data: unis } = await admin.from("universities").select("id").eq("country_id", countryId);
    const uniIds = (unis ?? []).map((u) => u.id);
    if (uniIds.length) {
      await admin.from("programmes").delete().in("university_id", uniIds);
      await admin.from("universities").delete().in("id", uniIds);
    }
    await admin.from("countries").delete().eq("id", countryId);
  }
  for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
});

describe("profiles", () => {
  it("are created automatically on sign-up", async () => {
    const { data } = await a.client.from("profiles").select("id, role").eq("id", a.id).single();
    expect(data).toMatchObject({ id: a.id, role: "user" });
  });

  it("are invisible to other users", async () => {
    const { data } = await a.client.from("profiles").select("id").eq("id", b.id);
    expect(data).toEqual([]);
  });

  it("let users edit their name but never their role", async () => {
    const ok = await a.client.from("profiles").update({ full_name: "Test A" }).eq("id", a.id);
    expect(ok.error).toBeNull();

    const escalate = await a.client.from("profiles").update({ role: "admin" }).eq("id", a.id);
    expect(escalate.error).not.toBeNull();

    const { data } = await admin.from("profiles").select("role").eq("id", a.id).single();
    expect(data?.role).toBe("user");
  });

  it("cannot be changed for someone else", async () => {
    await a.client.from("profiles").update({ full_name: "hacked" }).eq("id", b.id);
    const { data } = await admin.from("profiles").select("full_name").eq("id", b.id).single();
    expect(data?.full_name).not.toBe("hacked");
  });
});

describe("catalogue", () => {
  it("is readable by signed-in users", async () => {
    const { data, error } = await a.client.from("programmes").select("id").eq("id", programmeId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it("is not readable by anonymous visitors", async () => {
    const { data } = await anon.from("programmes").select("id").eq("id", programmeId);
    expect(data ?? []).toEqual([]);
  });

  it("cannot be written by regular users", async () => {
    const insert = await a.client
      .from("universities")
      .insert({ country_id: countryId, name: `Sneaky ${run}`, slug: `sneaky-${run}` });
    expect(insert.error).not.toBeNull();

    const fact = await a.client.from("admission_facts").insert({
      admission_cycle_id: cycleId,
      field_key: "application_deadline_non_eu",
      status: "ESTIMATED",
      display_value: "fake",
    });
    expect(fact.error).not.toBeNull();
  });
});

describe("admission facts integrity", () => {
  it("rejects a CONFIRMED fact without a source", async () => {
    const { error } = await admin.from("admission_facts").insert({
      admission_cycle_id: cycleId,
      field_key: "min_gpa",
      status: "CONFIRMED",
      display_value: "3.3/4.0",
    });
    expect(error).not.toBeNull();
  });

  it("allows only one current value per field", async () => {
    const first = await admin.from("admission_facts").insert({
      admission_cycle_id: cycleId,
      field_key: "application_deadline",
      status: "CONFIRMED",
      source_id: sourceId,
      display_value: "2027-03-31",
      evidence_quote: "Deadline: 31 March 2027",
    });
    expect(first.error).toBeNull();

    const duplicate = await admin.from("admission_facts").insert({
      admission_cycle_id: cycleId,
      field_key: "application_deadline",
      status: "ESTIMATED",
      display_value: "2027-04-15",
    });
    expect(duplicate.error?.code).toBe("23505");
  });
});

describe("tracked programmes", () => {
  it("can be added and seen by their owner only", async () => {
    const add = await a.client.from("user_programmes").insert({ user_id: a.id, programme_id: programmeId });
    expect(add.error).toBeNull();

    const own = await a.client.from("user_programmes").select("id").eq("programme_id", programmeId);
    expect(own.data).toHaveLength(1);

    const other = await b.client.from("user_programmes").select("id").eq("user_id", a.id);
    expect(other.data).toEqual([]);
  });

  it("cannot be created on behalf of another user", async () => {
    const { error } = await a.client.from("user_programmes").insert({ user_id: b.id, programme_id: programmeId });
    expect(error).not.toBeNull();
  });

  it("cannot be deleted by another user", async () => {
    await b.client.from("user_programmes").delete().eq("user_id", a.id);
    const { data } = await admin.from("user_programmes").select("id").eq("user_id", a.id);
    expect(data).toHaveLength(1);
  });
});

describe("reports", () => {
  it("can be requested on demand by their owner, starting QUEUED", async () => {
    const { data, error } = await a.client
      .from("reports")
      .insert({ kind: "PROGRAMME", scope_id: programmeId, title: "Test report" })
      .select("user_id, status")
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ user_id: a.id, status: "QUEUED" });
  });

  it("cannot be requested as a daily report, pre-filled, or for someone else", async () => {
    const daily = await a.client.from("reports").insert({ kind: "DAILY", title: "Fake daily" });
    expect(daily.error).not.toBeNull();

    // Only kind, scope_id and title may be set by users.
    const filled = await a.client.from("reports").insert({ kind: "TRACKER", title: "Fake", status: "COMPLETED" });
    expect(filled.error).not.toBeNull();
    const forB = await a.client.from("reports").insert({ kind: "TRACKER", title: "For B", user_id: b.id });
    expect(forB.error).not.toBeNull();
  });

  it("are invisible to other users and cannot be deleted by them", async () => {
    const seen = await b.client.from("reports").select("id").eq("user_id", a.id);
    expect(seen.data).toEqual([]);
    await b.client.from("reports").delete().eq("user_id", a.id);
    const { data } = await admin.from("reports").select("id").eq("user_id", a.id);
    expect(data).toHaveLength(1);
  });

  it("cannot be edited by their owner (only the worker writes results)", async () => {
    const { error } = await a.client.from("reports").update({ status: "COMPLETED" }).eq("user_id", a.id);
    expect(error).not.toBeNull();
  });
});

describe("notifications", () => {
  let notificationId = "";

  beforeAll(async () => {
    const { data, error } = await admin
      .from("notifications")
      .insert({ user_id: a.id, kind: "CHANGE", title: "Deadline changed", dedupe_key: `test-${run}` })
      .select("id")
      .single();
    if (error) throw error;
    notificationId = data.id;
  });

  it("are written by the worker only", async () => {
    const { error } = await a.client
      .from("notifications")
      .insert({ user_id: a.id, kind: "CHANGE", title: "Self-made", dedupe_key: `self-${run}` });
    expect(error).not.toBeNull();
  });

  it("can be marked read by their owner, but not otherwise edited", async () => {
    const read = await a.client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", notificationId);
    expect(read.error).toBeNull();
    const retitle = await a.client.from("notifications").update({ title: "Changed" }).eq("id", notificationId);
    expect(retitle.error).not.toBeNull();
  });

  it("hide email delivery details from their owner", async () => {
    const visible = await a.client.from("notifications").select("id, title, read_at").eq("id", notificationId);
    expect(visible.data).toHaveLength(1);
    const hidden = await a.client.from("notifications").select("email_error").eq("id", notificationId);
    expect(hidden.error).not.toBeNull();
  });

  it("are invisible to other users", async () => {
    const { data } = await b.client.from("notifications").select("id").eq("id", notificationId);
    expect(data).toEqual([]);
    await b.client.from("notifications").update({ read_at: null }).eq("id", notificationId);
    const after = await admin.from("notifications").select("read_at").eq("id", notificationId).single();
    expect(after.data?.read_at).not.toBeNull();
  });

  it("are deduplicated per user and key", async () => {
    const { error } = await admin
      .from("notifications")
      .insert({ user_id: a.id, kind: "CHANGE", title: "Again", dedupe_key: `test-${run}` });
    expect(error?.code).toBe("23505");
  });
});

describe("admin role", () => {
  it("unlocks catalogue writes", async () => {
    await admin.from("profiles").update({ role: "admin" }).eq("id", b.id);
    const { error } = await b.client
      .from("universities")
      .insert({ country_id: countryId, name: `Admin-made ${run}`, slug: `admin-made-${run}` });
    expect(error).toBeNull();
  });
});
