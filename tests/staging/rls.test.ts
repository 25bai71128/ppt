import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STAGING_HOST = "hdfpskidwrtxfiisverp.supabase.co";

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
    if (new URL(SUPABASE_URL).host !== STAGING_HOST) {
      throw new Error("Refusing to run staging RLS tests against a non-staging Supabase host");
    }

    const adminService = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const suffix = Date.now();
    const emailA = `qa-leader-a-${suffix}@example.com`;
    const emailB = `qa-leader-b-${suffix}@example.com`;
    const password = "QA_Password_123456!";

    let userAId: string | null = null;
    let userBId: string | null = null;
    let teamIds: string[] = [];
    const privateFixturePath = `qa-fixtures/${suffix}/private.pdf`;
    let privateFixtureQueued = false;
    let savedRegistrationSettings: Array<{ key: string; value: unknown }> = [];

    try {
      const { data: userAData, error: createAErr } =
        await adminService.auth.admin.createUser({
          email: emailA,
          password,
          email_confirm: true,
        });
      expect(createAErr).toBeNull();
      expect(userAData.user).not.toBeNull();
      userAId = userAData.user!.id;

      const { data: userBData, error: createBErr } =
        await adminService.auth.admin.createUser({
          email: emailB,
          password,
          email_confirm: true,
        });
      expect(createBErr).toBeNull();
      expect(userBData.user).not.toBeNull();
      userBId = userBData.user!.id;

      const { data: registrationSettings, error: settingsReadError } =
        await adminService
          .from("site_settings")
          .select("key, value")
          .in("key", ["registration_opens_at", "registration_closes_at"]);
      expect(settingsReadError).toBeNull();
      savedRegistrationSettings = registrationSettings ?? [];
      expect(savedRegistrationSettings).toHaveLength(2);
      for (const key of ["registration_opens_at", "registration_closes_at"]) {
        const value =
          key === "registration_opens_at"
            ? new Date(Date.now() - 60_000).toISOString()
            : new Date(Date.now() + 60 * 60_000).toISOString();
        const { error: settingUpdateError } = await adminService
          .from("site_settings")
          .update({ value })
          .eq("key", key);
        expect(settingUpdateError).toBeNull();
      }

      const clientA = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const clientB = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const anonymousClient = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: sessionA, error: signInAError } =
        await clientA.auth.signInWithPassword({ email: emailA, password });
      expect(signInAError).toBeNull();
      expect(sessionA.user?.id).toBe(userAId);
      const { data: sessionB, error: signInBError } =
        await clientB.auth.signInWithPassword({ email: emailB, password });
      expect(signInBError).toBeNull();
      expect(sessionB.user?.id).toBe(userBId);

      // QA-21: user_metadata role tampering must have zero effect on is_admin()
      const { error: metadataUpdateError } = await clientA.auth.updateUser({
        data: { role: "admin" },
      });
      expect(metadataUpdateError).toBeNull();
      const { data: isAdminRes, error: isAdminError } = await clientA.rpc("is_admin");
      expect(isAdminError).toBeNull();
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
      teamIds = successes
        .map((result) => result.data)
        .filter((id): id is string => typeof id === "string");
      expect(successes.length).toBe(1);
      expect(
        parallelResults
          .filter((result) => result.error)
          .every((result) => result.error?.code === "23505")
      ).toBe(true);

      // Cross-team isolation: Team B cannot read Team A
      const { data: crossTeams } = await clientB.from("teams").select("*");
      expect(crossTeams?.length ?? 0).toBe(0);

      const teamId = teamIds[0];
      expect(teamId).toBeTruthy();
      const { data: eligibilityRows, error: eligibilityReadError } =
        await adminService
          .from("team_member_eligibility")
          .select("declares_girl")
          .eq("team_id", teamId);
      expect(eligibilityReadError).toBeNull();
      expect(eligibilityRows).toHaveLength(2);
      expect(eligibilityRows?.filter((row) => row.declares_girl)).toHaveLength(1);

      // Private object must remain inaccessible to anonymous storage clients.
      const { error: queueFixtureError } = await adminService
        .from("storage_cleanup_queue")
        .insert({
          storage_path: privateFixturePath,
          reason: "staging_rls_fixture",
        });
      expect(queueFixtureError).toBeNull();
        privateFixtureQueued = true;
      const { error: fixtureUploadError } = await adminService.storage
        .from("submissions")
        .upload(privateFixturePath, Buffer.from("%PDF-1.4\n%%EOF"), {
          contentType: "application/pdf",
          upsert: false,
        });
      expect(fixtureUploadError).toBeNull();
      const { data: anonymousFile, error: anonymousDownloadError } =
        await anonymousClient.storage.from("submissions").download(privateFixturePath);
      expect(anonymousDownloadError !== null || anonymousFile === null).toBe(true);

      // Untrusted clients cannot use the old caller-controlled scan-status RPC.
      const { error: directConfirmError } = await clientA.rpc(
        "confirm_submission",
        {
          p_intent: "00000000-0000-0000-0000-000000000000",
          p_size: 1,
          p_sha256: "0".repeat(64),
          p_type: "pdf",
          p_filename: "test.pdf",
          p_scan_status: "clean",
        }
      );
      expect(directConfirmError?.code).toBe("42501");

      // QA-41: Participant cannot call admin RPCs
      const { error: grantErr } = await clientA.rpc("grant_admin", {
        p_target_user_id: userAId,
        p_role: "super_admin",
      });
      expect(grantErr).not.toBeNull();
      const { error: adminSearchError } = await clientA.rpc(
        "admin_search_submissions",
        {
          p_query: "",
          p_status: "all",
          p_page: 1,
          p_page_size: 50,
        }
      );
      expect(adminSearchError).not.toBeNull();

      // QA-42: audit_logs UPDATE/DELETE denied
      const { error: auditDelErr } = await clientA.from("audit_logs").delete().neq("id", 0);
      expect(auditDelErr).not.toBeNull();
    } finally {
      const cleanupErrors: unknown[] = [];
      const cleanup = async (operation: () => Promise<unknown>) => {
        try {
          await operation();
        } catch (error) {
          cleanupErrors.push(error);
        }
      };

      for (const teamId of teamIds) {
        await cleanup(async () => {
          const { error } = await adminService.rpc("erase_team", {
            p_team_id: teamId,
            p_reason: "Staging RLS test cleanup",
          });
          if (error) throw error;
        });
      }
      if (privateFixtureQueued) {
        await cleanup(async () => {
          const { error } = await adminService.storage
            .from("submissions")
            .remove([privateFixturePath]);
          if (error) throw error;
          const { error: queueUpdateError } = await adminService
            .from("storage_cleanup_queue")
            .update({ last_successful_cleanup_at: new Date().toISOString() })
            .eq("storage_path", privateFixturePath);
          if (queueUpdateError) throw queueUpdateError;
        });
      }
      for (const setting of savedRegistrationSettings) {
        await cleanup(async () => {
          const { error } = await adminService
            .from("site_settings")
            .update({ value: setting.value })
            .eq("key", setting.key);
          if (error) throw error;
        });
      }
      if (userAId) {
        await cleanup(async () => {
          const { error } = await adminService.auth.admin.deleteUser(userAId!);
          if (error) throw error;
        });
      }
      if (userBId) {
        await cleanup(async () => {
          const { error } = await adminService.auth.admin.deleteUser(userBId!);
          if (error) throw error;
        });
      }
      if (cleanupErrors.length > 0) {
        throw new Error(`Staging fixture cleanup failed for ${cleanupErrors.length} operation(s)`);
      }
    }
  });
});
