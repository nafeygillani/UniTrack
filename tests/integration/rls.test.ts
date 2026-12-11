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

describe("documents and academic profile", () => {
  const pdf = new Blob(["%PDF-1.4 test"], { type: "application/pdf" });
  let pathA = "";
  let docA = "";

  afterAll(async () => {
    if (pathA) await admin.storage.from("documents").remove([pathA]);
  });

  it("lets users upload only into their own folder", async () => {
    pathA = `${a.id}/${run}-transcript.pdf`;
    const own = await a.client.storage.from("documents").upload(pathA, pdf, { contentType: "application/pdf" });
    expect(own.error).toBeNull();
    const other = await a.client.storage.from("documents").upload(`${b.id}/${run}-x.pdf`, pdf, { contentType: "application/pdf" });
    expect(other.error).not.toBeNull();
  });

  it("rejects file types that are not PDF or images", async () => {
    const html = new Blob(["<script>alert(1)</script>"], { type: "text/html" });
    const { error } = await a.client.storage.from("documents").upload(`${a.id}/${run}-x.html`, html, { contentType: "text/html" });
    expect(error).not.toBeNull();
  });

  it("keeps files private to their owner", async () => {
    const own = await a.client.storage.from("documents").download(pathA);
    expect(own.error).toBeNull();
    const other = await b.client.storage.from("documents").download(pathA);
    expect(other.error).not.toBeNull();
    const signed = await b.client.storage.from("documents").createSignedUrl(pathA, 60);
    expect(signed.error).not.toBeNull();
    const anonymous = await anon.storage.from("documents").download(pathA);
    expect(anonymous.error).not.toBeNull();
  });

  it("registers documents only in the owner's folder and never as extracted", async () => {
    const row = { kind: "TRANSCRIPT" as const, file_name: "transcript.pdf", mime_type: "application/pdf", size_bytes: 13 };
    const ok = await a.client.from("user_documents").insert({ ...row, storage_path: pathA, extraction_status: "QUEUED" }).select("id").single();
    expect(ok.error).toBeNull();
    docA = ok.data!.id;
    const foreign = await a.client.from("user_documents").insert({ ...row, storage_path: `${b.id}/${run}-y.pdf` });
    expect(foreign.error).not.toBeNull();
    const preConfirmed = await a.client.from("user_documents").insert({ ...row, storage_path: `${a.id}/${run}-z.pdf`, extraction_status: "CONFIRMED" });
    expect(preConfirmed.error).not.toBeNull();
    const extracted = await a.client.from("user_documents").update({ extracted: { cgpa: 4 } } as never).eq("id", docA);
    expect(extracted.error).not.toBeNull();
  });

  it("hides documents from other users", async () => {
    const { data } = await b.client.from("user_documents").select("id").eq("id", docA);
    expect(data).toEqual([]);
    await b.client.from("user_documents").delete().eq("id", docA);
    const still = await admin.from("user_documents").select("id").eq("id", docA);
    expect(still.data).toHaveLength(1);
  });

  it("allows only dismissing a ready draft", async () => {
    const queued = await a.client.from("user_documents").update({ extraction_status: "DISMISSED" }).eq("id", docA).select("id");
    expect(queued.data).toEqual([]);
    await admin.from("user_documents").update({ extraction_status: "READY", extracted: { cgpa: 3.2 } }).eq("id", docA);
    // Confirming directly is refused (policy check fails); only the RPC confirms.
    await a.client.from("user_documents").update({ extraction_status: "CONFIRMED" }).eq("id", docA);
    expect((await admin.from("user_documents").select("extraction_status").eq("id", docA).single()).data?.extraction_status).toBe("READY");
  });

  it("saves a profile only through the RPC, as a new current version", async () => {
    const direct = await a.client.from("academic_profiles").insert({ user_id: a.id, version: 1 } as never);
    expect(direct.error).not.toBeNull();

    const payload = {
      degree_name: "BS Computer Science",
      cgpa: 3.2,
      grading_scale: 4,
      source_document_ids: [docA],
      courses: [{ name: "Calculus I", credits: 3, grade: "A", category: "MATHEMATICS", category_confirmed: true }],
      english_tests: [{ test_type: "IELTS", overall: 7, source_document_id: docA }],
    };
    const first = await a.client.rpc("save_academic_profile", { p: payload });
    expect(first.error).toBeNull();
    const second = await a.client.rpc("save_academic_profile", { p: { ...payload, cgpa: 3.3 } });
    expect(second.error).toBeNull();

    const { data: versions } = await a.client.from("academic_profiles").select("version, is_current, cgpa").order("version");
    expect(versions).toEqual([
      { version: 1, is_current: false, cgpa: 3.2 },
      { version: 2, is_current: true, cgpa: 3.3 },
    ]);
    const courses = await a.client.from("academic_courses").select("name, category").eq("profile_id", second.data!);
    expect(courses.data).toEqual([{ name: "Calculus I", category: "MATHEMATICS" }]);
    const doc = await admin.from("user_documents").select("extraction_status").eq("id", docA).single();
    expect(doc.data?.extraction_status).toBe("CONFIRMED");

    const other = await b.client.from("academic_profiles").select("id");
    expect(other.data).toEqual([]);
    const otherCourses = await b.client.from("academic_courses").select("id").eq("profile_id", second.data!);
    expect(otherCourses.data).toEqual([]);
  });

  it("ignores another user's documents cited in the RPC", async () => {
    const id = await b.client.rpc("save_academic_profile", { p: { degree_name: "X", source_document_ids: [docA] } });
    expect(id.error).toBeNull();
    const row = await admin.from("academic_profiles").select("source_document_ids").eq("id", id.data!).single();
    expect(row.data?.source_document_ids).toEqual([]);
  });

  it("rejects a CGPA above the grading scale", async () => {
    const { error } = await a.client.rpc("save_academic_profile", { p: { cgpa: 4.5, grading_scale: 4 } });
    expect(error).not.toBeNull();
  });
});

describe("eligibility", () => {
  let rulesId = "";

  beforeAll(async () => {
    const rules = await admin
      .from("requirement_rules")
      .insert({ programme_id: programmeId, input_hash: `test-${run}`, fact_ids: [], parser_version: "test", rules: [] })
      .select("id")
      .single();
    if (rules.error) throw rules.error;
    rulesId = rules.data.id;
    const evaluation = await admin.from("eligibility_evaluations").insert({ user_id: a.id, programme_id: programmeId, rules_id: rulesId, overall: "MEETS", results: { results: [] } });
    if (evaluation.error) throw evaluation.error;
  });

  it("lets signed-in users read requirement rules but not write them", async () => {
    const read = await b.client.from("requirement_rules").select("id").eq("id", rulesId);
    expect(read.data).toEqual([{ id: rulesId }]);
    const write = await b.client.from("requirement_rules").insert({ programme_id: programmeId, input_hash: `x-${run}`, fact_ids: [], parser_version: "x", rules: [] });
    expect(write.error).not.toBeNull();
  });

  it("shows each user only their own evaluations", async () => {
    const own = await a.client.from("eligibility_evaluations").select("overall").eq("programme_id", programmeId);
    expect(own.data).toEqual([{ overall: "MEETS" }]);
    const other = await b.client.from("eligibility_evaluations").select("id").eq("programme_id", programmeId);
    expect(other.data).toEqual([]);
  });

  it("never lets users write evaluations, even their own", async () => {
    const insert = await b.client.from("eligibility_evaluations").insert({ user_id: b.id, programme_id: programmeId, overall: "MEETS" });
    expect(insert.error).not.toBeNull();
    await a.client.from("eligibility_evaluations").update({ overall: "DOES_NOT_MEET" }).eq("programme_id", programmeId);
    await a.client.from("eligibility_evaluations").delete().eq("programme_id", programmeId);
    const after = await admin.from("eligibility_evaluations").select("overall").eq("user_id", a.id).eq("programme_id", programmeId);
    expect(after.data).toEqual([{ overall: "MEETS" }]);
  });
});

describe("sign-in activity", () => {
  let adminUser: { id: string; client: Client };

  beforeAll(async () => {
    adminUser = await makeUser("admin");
    const role = await admin.from("profiles").update({ role: "admin" }).eq("id", adminUser.id);
    if (role.error) throw role.error;
    const events = await admin.from("sign_in_events").insert([
      { user_id: a.id, ip: "203.0.113.7", user_agent: "test", method: "google" },
      { user_id: b.id, ip: "198.51.100.9", user_agent: "test", method: "email" },
    ]);
    if (events.error) throw events.error;
  });

  it("lets admins read every account's sign-ins", async () => {
    const { data } = await adminUser.client.from("sign_in_events").select("ip").in("user_id", [a.id, b.id]).order("ip");
    expect(data).toEqual([{ ip: "198.51.100.9" }, { ip: "203.0.113.7" }]);
  });

  it("hides sign-ins from other users, even their own", async () => {
    const own = await a.client.from("sign_in_events").select("id");
    expect(own.data).toEqual([]);
  });

  it("never lets users write sign-ins", async () => {
    const insert = await a.client.from("sign_in_events").insert({ user_id: a.id, ip: "192.0.2.1" });
    expect(insert.error).not.toBeNull();
    const forged = await adminUser.client.from("sign_in_events").insert({ user_id: adminUser.id, ip: "192.0.2.1" });
    expect(forged.error).not.toBeNull();
  });
});
