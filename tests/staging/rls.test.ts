import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STAGING_HOST = "hdfpskidwrtxfiisverp.supabase.co";
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function createTotpCode(secret: string): string {
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const character of secret.replace(/=+$/, "").toUpperCase()) {
    const digit = BASE32.indexOf(character);
    if (digit < 0) throw new Error("Invalid TOTP secret encoding");
    accumulator = (accumulator << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >> bits) & 0xff);
      accumulator &= (1 << bits) - 1;
    }
  }

  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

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
      userAId = userAData.user?.id ?? null;
      expect(createAErr).toBeNull();
      expect(userAData.user).not.toBeNull();

      const { data: userBData, error: createBErr } =
        await adminService.auth.admin.createUser({
          email: emailB,
          password,
          email_confirm: true,
        });
      userBId = userBData.user?.id ?? null;
      expect(createBErr).toBeNull();
      expect(userBData.user).not.toBeNull();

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
      const { data: updatedUserData, error: updatedUserError } =
        await clientA.auth.getUser();
      expect(updatedUserError).toBeNull();
      expect(updatedUserData.user?.user_metadata.role).toBe("admin");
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
      expect(parallelResults).toHaveLength(10);
      const successes = parallelResults.filter((r) => !r.error);
      teamIds = successes
        .map((result) => result.data)
        .filter((id): id is string => typeof id === "string");
      expect(successes.length).toBe(1);
      const conflicts = parallelResults.filter((result) => result.error);
      expect(conflicts).toHaveLength(9);
      expect(conflicts.every((result) => result.error?.code === "23505")).toBe(true);

      // Cross-team isolation: Team B cannot read Team A
      const { data: crossTeams, error: crossTeamsError } = await clientB
        .from("teams")
        .select("*");
      expect(crossTeamsError).toBeNull();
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
      const { data: participantEligibility, error: participantEligibilityError } =
        await clientA.from("team_member_eligibility").select("*");
      expect(
        participantEligibilityError?.code === "42501" ||
          (!participantEligibilityError && (participantEligibility?.length ?? 0) === 0)
      ).toBe(true);

      // Private object must remain inaccessible to anonymous storage clients.
      privateFixtureQueued = true;
      const { error: queueFixtureError } = await adminService
        .from("storage_cleanup_queue")
        .insert({
          storage_path: privateFixturePath,
          reason: "staging_rls_fixture",
        });
      expect(queueFixtureError).toBeNull();
      const { error: fixtureUploadError } = await adminService.storage
        .from("submissions")
        .upload(privateFixturePath, Buffer.from("%PDF-1.4\n%%EOF"), {
          contentType: "application/pdf",
          upsert: false,
        });
      expect(fixtureUploadError).toBeNull();
      const { data: knownPrivateFile, error: knownPrivateFileError } =
        await adminService.storage.from("submissions").download(privateFixturePath);
      expect(knownPrivateFileError).toBeNull();
      expect(knownPrivateFile).not.toBeNull();

      const { data: anonymousList, error: anonymousListError } =
        await anonymousClient.storage.from("submissions").list("qa-fixtures", { limit: 10 });
      expect(anonymousListError !== null || (anonymousList?.length ?? 0) === 0).toBe(true);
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

      const { data: submission, error: submissionInsertError } = await adminService
        .from("submissions")
        .insert({ team_id: teamId })
        .select("id")
        .single();
      expect(submissionInsertError).toBeNull();
      if (!submission?.id) throw new Error("Staging submission fixture was not created");

      const { data: skippedVersion, error: skippedVersionError } = await adminService
        .from("submission_versions")
        .insert({
          submission_id: submission.id,
          version_number: 1,
          storage_path: privateFixturePath,
          original_filename: "unscanned.pdf",
          detected_type: "pdf",
          size_bytes: 17,
          sha256: "a".repeat(64),
          scan_status: "skipped",
          uploaded_by: userAId!,
        })
        .select("id")
        .single();
      expect(skippedVersionError).toBeNull();
      if (!skippedVersion?.id) {
        throw new Error("Staging skipped-version fixture was not created");
      }

      const { error: participantDownloadError } = await clientA.rpc(
        "resolve_download_target",
        { p_version_id: skippedVersion.id }
      );
      expect(participantDownloadError?.code).toBe("P0002");

      const { error: grantAdminError } = await adminService.from("admin_users").insert({
        user_id: userAId!,
        role: "admin",
      });
      expect(grantAdminError).toBeNull();

      const { data: enrolledFactor, error: factorEnrollError } =
        await clientA.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `qa-unscanned-${suffix}`,
        });
      expect(factorEnrollError).toBeNull();
      if (factorEnrollError || !enrolledFactor?.totp?.secret) {
        throw new Error("Staging TOTP enrollment failed");
      }

      const { data: challenge, error: challengeError } =
        await clientA.auth.mfa.challenge({ factorId: enrolledFactor.id });
      expect(challengeError).toBeNull();
      if (challengeError || !challenge) {
        throw new Error("Staging TOTP challenge failed");
      }
      const { error: verifyFactorError } = await clientA.auth.mfa.verify({
        factorId: enrolledFactor.id,
        challengeId: challenge.id,
        code: createTotpCode(enrolledFactor.totp.secret),
      });
      expect(verifyFactorError).toBeNull();

      const { data: adminCheck, error: adminCheckError } =
        await clientA.rpc("is_admin");
      expect(adminCheckError).toBeNull();
      expect(adminCheck).toBe(true);

      const { data: adminDownloadTarget, error: adminDownloadError } =
        await clientA.rpc("resolve_download_target", {
          p_version_id: skippedVersion.id,
        });
      expect(adminDownloadError).toBeNull();
      expect(adminDownloadTarget).toHaveLength(1);
      expect(adminDownloadTarget?.[0].scan_status).toBe("skipped");

      const { error: otherParticipantDownloadError } = await clientB.rpc(
        "resolve_download_target",
        { p_version_id: skippedVersion.id }
      );
      expect(otherParticipantDownloadError?.code).toBe("P0002");

      const { data: unscannedAudit, error: unscannedAuditError } = await adminService
        .from("audit_logs")
        .select("action, entity_type, entity_id, before_data, after_data")
        .eq("action", "admin.download_unscanned")
        .eq("entity_id", skippedVersion.id);
      expect(unscannedAuditError).toBeNull();
      expect(unscannedAudit).toHaveLength(1);
      expect(unscannedAudit?.[0]).toMatchObject({
        action: "admin.download_unscanned",
        entity_type: "submission_version",
        entity_id: skippedVersion.id,
        before_data: null,
        after_data: { scan_status: "skipped" },
      });

      // QA-42: audit_logs UPDATE/DELETE denied
      const { error: auditDelErr } = await clientA.from("audit_logs").delete().neq("id", 0);
      expect(auditDelErr).not.toBeNull();
    } finally {
      const cleanupErrors: string[] = [];
      const cleanup = async (fixture: string, operation: () => Promise<unknown>) => {
        try {
          await operation();
        } catch {
          cleanupErrors.push(fixture);
        }
      };

      for (const teamId of teamIds) {
        await cleanup(`team ${teamId}`, async () => {
          const { error } = await adminService.rpc("erase_team", {
            p_team_id: teamId,
            p_reason: "Staging RLS test cleanup",
          });
          if (error) throw error;
        });
      }
      if (privateFixtureQueued) {
        await cleanup(`storage fixture ${privateFixturePath}`, async () => {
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
        await cleanup(`setting ${setting.key}`, async () => {
          const { error } = await adminService
            .from("site_settings")
            .update({ value: setting.value })
            .eq("key", setting.key);
          if (error) throw error;
        });
      }
      if (userAId) {
        const id = userAId;
        await cleanup(`user ${id}`, async () => {
          const { error } = await adminService.auth.admin.deleteUser(id);
          if (error) throw error;
        });
      }
      if (userBId) {
        const id = userBId;
        await cleanup(`user ${id}`, async () => {
          const { error } = await adminService.auth.admin.deleteUser(id);
          if (error) throw error;
        });
      }
      if (cleanupErrors.length > 0) {
        throw new Error(`Staging cleanup failed; remaining fixtures: ${cleanupErrors.join(", ")}`);
      }
    }
  });
});
