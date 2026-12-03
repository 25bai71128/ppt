import { NextResponse } from "next/server";
import { setSettingSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { requireAdminApi } from "@/lib/security/require-admin";
import { isSupportedTimeZone } from "@/lib/time";

const SUPER_ADMIN_KEYS = new Set([
  "registration_opens_at",
  "registration_closes_at",
  "submission_closes_at",
  "max_file_bytes",
  "results_visible",
]);

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = setSettingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid setting payload" },
      { status: 400 }
    );
  }
  if (
    parsed.data.key === "event_timezone" &&
    !isSupportedTimeZone(parsed.data.value)
  ) {
    return NextResponse.json({ error: "Invalid event timezone" }, { status: 400 });
  }

  const isSensitive = SUPER_ADMIN_KEYS.has(parsed.data.key);
  const auth = await requireAdminApi({
    superAdminOnly: isSensitive,
    requireRecentReauth: isSensitive,
  });
  if (!auth.ok) return auth.response;

  const { error } = await auth.supabase.rpc("set_setting", {
    p_key: parsed.data.key,
    p_value: parsed.data.value,
  });

  if (error) {
    const status = error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({ ok: true });
}
