import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const STAGING_HOST = "hdfpskidwrtxfiisverp.supabase.co";
const ACCOUNTS_PATH = path.resolve(process.cwd(), ".test-accounts.local.json");
const ALLOWED_TEST_EMAILS = new Set([
  "leader1@example.test",
  "leader2@example.test",
  "admin-test@example.test",
]);

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local not found");
  }
  const env = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

async function findTestUsers(adminClient) {
  const matched = [];
  let page = 1;
  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw error;
    for (const u of data?.users ?? []) {
      const email = (u.email || "").toLowerCase();
      if (ALLOWED_TEST_EMAILS.has(email)) {
        matched.push({ id: u.id, email });
      }
    }
    if (!data?.users || data.users.length < 200) break;
    page += 1;
  }
  return matched;
}

async function cleanupTeamData(adminClient, userId) {
  const { data: teams, error: teamErr } = await adminClient
    .from("teams")
    .select("id")
    .eq("leader_user_id", userId);
  if (teamErr) throw teamErr;

  for (const team of teams ?? []) {
    const { data: subs } = await adminClient
      .from("submissions")
      .select("id")
      .eq("team_id", team.id);
    const subIds = (subs ?? []).map((s) => s.id);

    let storagePaths = [];
    if (subIds.length > 0) {
      const { data: vers } = await adminClient
        .from("submission_versions")
        .select("storage_path")
        .in("submission_id", subIds);
      storagePaths = (vers ?? []).map((v) => v.storage_path).filter(Boolean);

      await adminClient.from("reviews").delete().in("submission_id", subIds);
      await adminClient
        .from("submissions")
        .update({ current_version_id: null })
        .eq("id", subIds[0]);

      if (vers && vers.length > 0) {
        // Trigger allows deletion only if retention_delete isn't blocking, or call erase_team when possible;
        // surface exact error if versions_immutable trigger rejects direct delete.
        const { error: verDelErr } = await adminClient
          .from("submission_versions")
          .delete()
          .in("submission_id", subIds);
        if (verDelErr) {
          throw new Error(
            `submission_versions delete blocked (${verDelErr.message}). Use erase_team RPC or SQL retention_delete for versioned test teams.`
          );
        }
      }
      await adminClient.from("submissions").delete().eq("team_id", team.id);
    }

    const { data: intents } = await adminClient
      .from("upload_intents")
      .select("storage_path")
      .eq("team_id", team.id);
    for (const i of intents ?? []) {
      if (i.storage_path) storagePaths.push(i.storage_path);
    }

    if (storagePaths.length > 0) {
      await adminClient.storage.from("submissions").remove([...new Set(storagePaths)]);
    }

    await adminClient.from("upload_intents").delete().eq("team_id", team.id);
    await adminClient.from("submission_overrides").delete().eq("team_id", team.id);
    await adminClient.from("teams").delete().eq("id", team.id);
  }
}

async function main() {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local");
  }

  const parsedHost = new URL(url).host;
  if (parsedHost !== STAGING_HOST) {
    throw new Error(`Refusing to run against non-staging host: ${parsedHost}`);
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const users = await findTestUsers(adminClient);
  for (const user of users) {
    await cleanupTeamData(adminClient, user.id);
    await adminClient.from("admin_users").delete().eq("user_id", user.id);
    const { error: delErr } = await adminClient.auth.admin.deleteUser(user.id);
    if (delErr) throw delErr;
  }

  if (fs.existsSync(ACCOUNTS_PATH)) {
    fs.unlinkSync(ACCOUNTS_PATH);
  }

  console.log(`Cleaned up ${users.length} staging test account(s) matching the allow-listed test emails.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Failed to cleanup test accounts");
  process.exit(1);
});
