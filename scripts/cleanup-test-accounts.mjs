import fs from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

const STAGING_HOST = "hdfpskidwrtxfiisverp.supabase.co";
const ACCOUNTS_PATH = path.resolve(process.cwd(), ".test-accounts.local.json");
const ALLOWED_TEST_EMAILS = new Set([
  "leader1@example.test",
  "leader2@example.test",
  "admin-test@example.test",
]);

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
    const { data: paths, error: eraseError } = await adminClient.rpc("erase_team", {
      p_team_id: team.id,
      p_reason: "Staging test account cleanup",
    });
    if (eraseError) throw eraseError;
    const storagePaths = [
      ...new Set((paths ?? []).map((row) => row.storage_path).filter(Boolean)),
    ];

    if (storagePaths.length > 0) {
      const { error: storageErr } = await adminClient.storage
        .from("submissions")
        .remove([...new Set(storagePaths)]);
      if (storageErr) {
        throw new Error(
          `Storage cleanup failed for team ${team.id}; cleanup records were preserved for retry: ${storageErr.message}`
        );
      }
      const { error: markCleanupErr } = await adminClient
        .from("storage_cleanup_queue")
        .update({ last_successful_cleanup_at: new Date().toISOString() })
        .in("storage_path", storagePaths);
      if (markCleanupErr) throw markCleanupErr;
    }
  }
}

async function main() {
  loadEnvConfig(process.cwd());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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
    const { error: adminDeleteError } = await adminClient
      .from("admin_users")
      .delete()
      .eq("user_id", user.id);
    if (adminDeleteError) throw adminDeleteError;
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
