import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

const STAGING_HOST = "hdfpskidwrtxfiisverp.supabase.co";
const ACCOUNTS_PATH = path.resolve(process.cwd(), ".test-accounts.local.json");

function makePassword() {
  return `Qa_${crypto.randomBytes(15).toString("base64url")}!9`;
}

async function ensureUser(adminClient, role, email) {
  const password = makePassword();
  const { data: created, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (!error && created.user) {
    if (role === "admin") {
      const { error: roleError } = await adminClient.from("admin_users").upsert({
        user_id: created.user.id,
        role: "admin",
      });
      if (roleError) throw roleError;
    }
    return { role, user_id: created.user.id, email, password, status: "created" };
  }

  // If already exists from an earlier staging run, reset password & ensure confirmed
  let page = 1;
  while (true) {
    const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (listErr) throw listErr;
    const match = (listData?.users ?? []).find(
      (u) => (u.email || "").toLowerCase() === email.toLowerCase()
    );
    if (match) {
      const { error: updErr } = await adminClient.auth.admin.updateUserById(match.id, {
        password,
        email_confirm: true,
      });
      if (updErr) throw updErr;
      if (role === "admin") {
        const { error: roleError } = await adminClient.from("admin_users").upsert({
          user_id: match.id,
          role: "admin",
        });
        if (roleError) throw roleError;
      }
      return { role, user_id: match.id, email, password, status: "updated" };
    }
    if (!listData?.users || listData.users.length < 200) break;
    page += 1;
  }

  throw error || new Error(`Failed to create or locate staging user for role ${role}`);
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

  const specs = [
    { role: "leader1", email: "leader1@example.test" },
    { role: "leader2", email: "leader2@example.test" },
    { role: "admin", email: "admin-test@example.test" },
  ];

  const accounts = [];
  for (const spec of specs) {
    accounts.push(await ensureUser(adminClient, spec.role, spec.email));
  }

  const payload = {
    staging_host: STAGING_HOST,
    created_at: new Date().toISOString(),
    accounts: accounts.map(({ role, user_id, email, password }) => ({
      role,
      user_id,
      email,
      password,
    })),
  };

  if (fs.existsSync(ACCOUNTS_PATH)) {
    fs.chmodSync(ACCOUNTS_PATH, 0o600);
  }
  fs.writeFileSync(ACCOUNTS_PATH, JSON.stringify(payload, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });

  // Intentionally print NO emails, passwords, user IDs, or keys to stdout
  const summary = accounts.map((a) => `${a.role}:${a.status}`).join(", ");
  console.log(`Staging test accounts ready (${summary}). Credentials written only to .test-accounts.local.json.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Failed to seed test accounts");
  process.exit(1);
});
