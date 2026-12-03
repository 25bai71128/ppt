import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/env";
import { sanitizeNextPath } from "@/lib/security/redirect";

const resendSchema = z
  .object({
    email: z.string().trim().email().max(254),
    next: z.string().max(2048).optional(),
  })
  .strict();

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please provide a valid email address" }, { status: 400 });
  }

  const ip = getClientIp(request);
  const emailLower = parsed.data.email.toLowerCase();

  const [rlIp, rlEmail] = await Promise.all([
    enforceRateLimit(`resend:ip:${ip}`, RATE_LIMITS.resetIp.limit, RATE_LIMITS.resetIp.windowSeconds),
    enforceRateLimit(`resend:email:${emailLower}`, RATE_LIMITS.resetEmail.limit, RATE_LIMITS.resetEmail.windowSeconds),
  ]);

  if (!rlIp.allowed || !rlEmail.allowed) {
    const retry = Math.max(rlIp.retryAfterSeconds, rlEmail.retryAfterSeconds);
    return NextResponse.json(
      { error: "Too many verification resend requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retry) } }
    );
  }

  const supabase = await createServerSupabaseClient();
  const baseUrl = getAppBaseUrl().replace(/\/$/, "");
  const safeNext = sanitizeNextPath(parsed.data.next);
  try {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: emailLower,
      options: {
        emailRedirectTo: `${baseUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`,
      },
    });
    if (error) {
      console.error("[resend-verification] Verification email request failed.");
    }
  } catch {
    console.error("[resend-verification] Verification email request failed.");
  }

  return NextResponse.json({
    ok: true,
    message: "If that account is pending verification, a new verification email has been sent.",
  });
}
