import { NextResponse } from "next/server";
import { updateTeamMembersSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rl = await enforceRateLimit(
    `team_write:${user.id}`,
    RATE_LIMITS.teamWrite.limit,
    RATE_LIMITS.teamWrite.windowSeconds
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many team updates. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = updateTeamMembersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid roster details" },
      { status: 400 }
    );
  }

  const { error } = await supabase.rpc("update_team_members", {
    p_team_id: parsed.data.team_id,
    p_members: parsed.data.members,
  });

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "One of the member emails is already registered on another team." },
        { status: 409 }
      );
    }
    if (error.code === "P0002") {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }
    if (error.code === "42501") {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: error.message || "Unable to update roster" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
