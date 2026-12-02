import { NextResponse } from "next/server";
import { grantOverrideSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { requireAdminApi } from "@/lib/security/require-admin";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminApi({
    superAdminOnly: true,
    requireRecentReauth: true,
  });
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = grantOverrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid override payload" },
      { status: 400 }
    );
  }

  const { data: overrideId, error } = await auth.supabase.rpc("grant_override", {
    p_team_id: parsed.data.team_id,
    p_hours: parsed.data.hours,
    p_reason: parsed.data.reason,
  });

  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({ ok: true, override_id: overrideId });
}
