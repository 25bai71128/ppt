import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

describe("Staging RLS & Anonymous Security Baseline (QA-23, QA-27, QA-41, QA-50)", () => {
  it("denies anonymous access to restricted tables, RPCs, and private storage bucket", async () => {
    if (!SUPABASE_URL || !ANON_KEY) {
      throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required");
    }

    const anon = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Restricted tables must deny or return empty for anon
    for (const table of [
      "admin_users",
      "team_member_eligibility",
      "teams",
      "team_members",
      "submissions",
      "submission_versions",
      "reviews",
      "audit_logs",
      "upload_intents",
      "submission_overrides",
      "rate_limit_buckets",
    ]) {
      const { data, error } = await anon.from(table).select("*").limit(5);
      expect(error !== null || (data?.length ?? 0) === 0).toBe(true);
    }

    // Non-public site_settings (results_visible) must not be readable by anon
    const { data: privateSetting } = await anon
      .from("site_settings")
      .select("*")
      .eq("key", "results_visible");
    expect(privateSetting?.length ?? 0).toBe(0);

    // Public site_settings ARE readable
    const { data: publicSettings, error: pubErr } = await anon
      .from("site_settings")
      .select("key, value")
      .eq("is_public", true);
    expect(pubErr).toBeNull();
    expect((publicSettings?.length ?? 0) >= 6).toBe(true);

    // Storage bucket 'submissions' must deny anonymous list & download (QA-27)
    const { data: listData, error: listErr } = await anon.storage
      .from("submissions")
      .list("", { limit: 10 });
    expect(listErr !== null || (listData?.length ?? 0) === 0).toBe(true);

    // Privileged RPCs must deny anon (QA-41)
    const { error: reviewErr } = await anon.rpc("review_submission", {
      p_submission: "00000000-0000-0000-0000-000000000000",
      p_decision: "selected",
      p_note: "test",
      p_expected_version: 1,
    });
    expect(reviewErr).not.toBeNull();

    const { error: exportErr } = await anon.rpc("export_decisions", {
      p_decision: "selected",
    });
    expect(exportErr).not.toBeNull();
  });

  it("runs authenticated multi-user RLS and concurrency checks when SERVICE_KEY is set", async () => {
    if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
      console.warn(
        "[staging] Skipping authenticated multi-user RLS tests: SUPABASE_SERVICE_ROLE_KEY not set in .env.local"
      );
      return;
    }

    const adminService = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const suffix = Date.now();
    const emailA = `qa-leader-a-${suffix}@example.com`;
    const emailB = `qa-leader-b-${suffix}@example.com`;
    const password = "QA_Password_123456!";

    const { data: userAData, error: createAErr } = await adminService.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
    });
    expect(createAErr).toBeNull();

    const { data: userBData, error: createBErr } = await adminService.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
    });
    expect(createBErr).toBeNull();

    const userAId = userAData.user!.id;
    const userBId = userBData.user!.id;

    try {
      const clientA = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const clientB = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      await clientA.auth.signInWithPassword({ email: emailA, password });
      await clientB.auth.signInWithPassword({ email: emailB, password });

      // QA-21: user_metadata role tampering must have zero effect on is_admin()
      await clientA.auth.updateUser({ data: { role: "admin" } });
      const { data: isAdminRes } = await clientA.rpc("is_admin");
      expect(isAdminRes).toBe(false);

      // QA-22: direct REST INSERT into teams must be denied
      const { error: directTeamInsertErr } = await clientA.from("teams").insert({
        team_name: `DirectHack-${suffix}`,
        leader_user_id: userAId,
      });
      expect(directTeamInsertErr).not.toBeNull();

      // QA-23: team_member_eligibility must be unreadable by participant
      const { error: eligErr } = await clientA.from("team_member_eligibility").select("*");
      expect(eligErr).not.toBeNull();

      // QA-24: 10 parallel create_team calls for Team A -> exactly 1 succeeds, others 409/23505
      const membersA = [
        { full_name: "Leader A", email: emailA, is_leader: true, declares_girl: true, affiliation: "CU" },
        { full_name: "Member A2", email: `qa-mem-a2-${suffix}@example.com`, is_leader: false, declares_girl: false, affiliation: "IDC" },
      ];

      const parallelResults = await Promise.all(
        Array.from({ length: 10 }, () =>
          clientA.rpc("create_team", {
            p_team_name: `Team-A-${suffix}`,
            p_members: membersA,
          })
        )
      );
      const successes = parallelResults.filter((r) => !r.error);
      expect(successes.length).toBe(1);

      // Cross-team isolation: Team B cannot read Team A
      const { data: crossTeams } = await clientB.from("teams").select("*");
      expect(crossTeams?.length ?? 0).toBe(0);

      // QA-41: Participant cannot call admin RPCs
      const { error: grantErr } = await clientA.rpc("grant_admin", {
        p_target_user_id: userAId,
        p_role: "super_admin",
      });
      expect(grantErr).not.toBeNull();

      // QA-42: audit_logs UPDATE/DELETE denied
      const { error: auditDelErr } = await clientA.from("audit_logs").delete().neq("id", 0);
      expect(auditDelErr).not.toBeNull();
    } finally {
      // Cleanup synthetic QA users and team via service role
      await adminService.from("teams").delete().eq("leader_user_id", userAId);
      await adminService.auth.admin.deleteUser(userAId);
      await adminService.auth.admin.deleteUser(userBId);
    }
  });
});
