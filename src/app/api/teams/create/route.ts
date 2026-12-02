import { NextResponse } from "next/server";
import { createTeamSchema } from "@/lib/schemas";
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

  const parsed = createTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid team details" },
      { status: 400 }
    );
  }

  const { data: teamId, error } = await supabase.rpc("create_team", {
    p_team_name: parsed.data.team_name,
    p_members: parsed.data.members,
  });

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Team name, leader account, or a member email is already registered with a team." },
        { status: 409 }
      );
    }
    if (error.code === "42501") {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: error.message || "Unable to create team" }, { status: 400 });
  }

  return NextResponse.json({ ok: true, team_id: teamId }, { status: 201 });
}
