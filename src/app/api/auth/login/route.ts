import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { loginSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { verifyCaptchaToken } from "@/lib/security/captcha";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 400 });
  }

  const ip = getClientIp(request);
  const emailLower = parsed.data.email.toLowerCase();

  const identityHash = createHash("sha256").update(emailLower).digest("hex");
  const rlIp = await enforceRateLimit(
    `login:ip:${ip}`,
    RATE_LIMITS.loginIp.limit,
    RATE_LIMITS.loginIp.windowSeconds
  );
  if (!rlIp.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait 15 minutes and complete CAPTCHA." },
      { status: 429, headers: { "Retry-After": String(rlIp.retryAfterSeconds) } }
    );
  }

  const captcha = await verifyCaptchaToken(parsed.data.captchaToken, ip);
  if (!captcha.ok) {
    return NextResponse.json({ error: captcha.error || "CAPTCHA check failed" }, { status: 400 });
  }

  const rlIdentity = await enforceRateLimit(
    `login:identity:${identityHash}`,
    RATE_LIMITS.login.limit,
    RATE_LIMITS.login.windowSeconds
  );
  if (!rlIdentity.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait 15 minutes and complete CAPTCHA." },
      { status: 429, headers: { "Retry-After": String(rlIdentity.retryAfterSeconds) } }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailLower,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    // Same generic message for unknown email and wrong password (§10)
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }

  const { data: hasAdmin } = await supabase.rpc("has_admin_account");
  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  const safeNext = sanitizeNextPath(parsed.data.next);
  if (hasAdmin && aalData?.currentLevel !== "aal2") {
    return NextResponse.json({
      ok: true,
      redirectTo: `/admin/mfa?next=${encodeURIComponent(safeNext.startsWith("/admin") ? safeNext : "/admin")}`,
    });
  }

  return NextResponse.json({
    ok: true,
    redirectTo: safeNext,
  });
}
