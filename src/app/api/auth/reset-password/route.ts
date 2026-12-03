import { NextResponse } from "next/server";
import { resetPasswordSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const noStoreHeaders = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid password" },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const ipLimit = await enforceRateLimit(
    `reset-password:ip:${getClientIp(request)}`,
    RATE_LIMITS.resetIp.limit,
    RATE_LIMITS.resetIp.windowSeconds
  );
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many password update attempts. Please try again later." },
      {
        status: 429,
        headers: {
          ...noStoreHeaders,
          "Retry-After": String(ipLimit.retryAfterSeconds),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    return NextResponse.json(
      { error: "A valid password reset session is required." },
      { status: 401, headers: noStoreHeaders }
    );
  }

  const userLimit = await enforceRateLimit(
    `reset-password:user:${user.id}`,
    RATE_LIMITS.resetEmail.limit,
    RATE_LIMITS.resetEmail.windowSeconds
  );
  if (!userLimit.allowed) {
    return NextResponse.json(
      { error: "Too many password update attempts. Please try again later." },
      {
        status: 429,
        headers: {
          ...noStoreHeaders,
          "Retry-After": String(userLimit.retryAfterSeconds),
        },
      }
    );
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return NextResponse.json(
      { error: "Unable to update password. Please request a new reset link if it expired." },
      { status: 400, headers: noStoreHeaders }
    );
  }

  return NextResponse.json({ ok: true }, { headers: noStoreHeaders });
}
