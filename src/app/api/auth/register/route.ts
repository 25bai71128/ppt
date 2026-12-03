import { NextResponse } from "next/server";
import { registerSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { verifyCaptchaToken } from "@/lib/security/captcha";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/env";
import { sanitizeNextPath } from "@/lib/security/redirect";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request);
  const rl = await enforceRateLimit(
    `register:ip:${ip}`,
    RATE_LIMITS.register.limit,
    RATE_LIMITS.register.windowSeconds
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid registration details" },
      { status: 400 }
    );
  }

  const captcha = await verifyCaptchaToken(parsed.data.captchaToken, ip);
  if (!captcha.ok) {
    return NextResponse.json({ error: captcha.error || "CAPTCHA check failed" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const baseUrl = getAppBaseUrl().replace(/\/$/, "");
  const safeNext = sanitizeNextPath(parsed.data.next);
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${baseUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });

  if (error) {
    // Avoid user enumeration; surface password weakness only if relevant
    if (error.message.toLowerCase().includes("password")) {
      return NextResponse.json(
        { error: "Password does not meet security requirements (minimum 10 characters, avoid breached passwords)." },
        { status: 400 }
      );
    }
    const message = error.message.toLowerCase();
    if (
      message.includes("already registered") ||
      message.includes("user_exists") ||
      message.includes("already been registered") ||
      message.includes("email rate limit") ||
      message.includes("email send rate limit") ||
      message.includes("cooldown")
    ) {
      return NextResponse.json({
        ok: true,
        message:
          "If your email is eligible, a verification link has been sent. Please verify your email before creating a team.",
      });
    }
    return NextResponse.json(
      { error: "Unable to complete registration right now. Please try again later." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    message:
      "If your email is eligible, a verification link has been sent. Please verify your email before creating a team.",
  });
}
