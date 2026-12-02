import { NextResponse } from "next/server";
import { selectProblemStatementSchema } from "@/lib/schemas";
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
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = selectProblemStatementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid problem statement selection" }, { status: 400 });
  }

  const { error } = await supabase.rpc("select_problem_statement", {
    p_ps_id: parsed.data.ps_id,
  });

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Problem statement has already been selected for this team." },
        { status: 409 }
      );
    }
    if (error.code === "P0002") {
      return NextResponse.json({ error: "Create your team first." }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Unable to select problem statement" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
