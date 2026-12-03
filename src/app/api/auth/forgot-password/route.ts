import { NextResponse } from "next/server";
import { forgotPasswordSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { verifyCaptchaToken } from "@/lib/security/captcha";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/env";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please provide a valid email address" }, { status: 400 });
  }

  const ip = getClientIp(request);
  const emailLower = parsed.data.email.toLowerCase();

  const [rlIp, rlEmail] = await Promise.all([
    enforceRateLimit(`reset:ip:${ip}`, RATE_LIMITS.resetIp.limit, RATE_LIMITS.resetIp.windowSeconds),
    enforceRateLimit(`reset:email:${emailLower}`, RATE_LIMITS.resetEmail.limit, RATE_LIMITS.resetEmail.windowSeconds),
  ]);

  if (!rlIp.allowed || !rlEmail.allowed) {
    const retry = Math.max(rlIp.retryAfterSeconds, rlEmail.retryAfterSeconds);
    return NextResponse.json(
      { error: "Too many reset requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retry) } }
    );
  }

  const captcha = await verifyCaptchaToken(parsed.data.captchaToken, ip);
  if (!captcha.ok) {
    return NextResponse.json({ error: captcha.error || "CAPTCHA check failed" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const baseUrl = getAppBaseUrl().replace(/\/$/, "");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(emailLower, {
      redirectTo: `${baseUrl}/auth/callback?next=/reset-password`,
    });
    if (error) {
      console.error("[forgot-password] Recovery email request failed.");
    }
  } catch {
    console.error("[forgot-password] Recovery email request failed.");
  }

  // Generic response either way (§10)
  return NextResponse.json({
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent.",
  });
}
