import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const verifySchema = z
  .object({
    factorId: z.string().uuid(),
    code: z.string().regex(/^[0-9]{6}$/),
    next: z.string().max(2048).optional(),
  })
  .strict();
const noStoreHeaders = { "Cache-Control": "no-store" };

function getAdminNextPath(rawNext: string | undefined): string {
  const safeNext = sanitizeNextPath(rawNext);
  return safeNext === "/admin" || safeNext.startsWith("/admin/")
    ? safeNext
    : "/admin";
}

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

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid authenticator code." },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: noStoreHeaders }
    );
  }

  const { data: hasAdminAccount, error: adminAccountError } =
    await supabase.rpc("has_admin_account");
  if (adminAccountError) {
    return NextResponse.json(
      { error: "Unable to verify admin access." },
      { status: 500, headers: noStoreHeaders }
    );
  }
  if (!hasAdminAccount) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: noStoreHeaders }
    );
  }

  const ip = getClientIp(request);
  const [userLimit, ipLimit] = await Promise.all([
    enforceRateLimit(
      `admin_mfa_verify:user:${user.id}`,
      RATE_LIMITS.login.limit,
      RATE_LIMITS.login.windowSeconds
    ),
    enforceRateLimit(
      `admin_mfa_verify:ip:${ip}`,
      RATE_LIMITS.resetIp.limit,
      RATE_LIMITS.resetIp.windowSeconds
    ),
  ]);
  if (!userLimit.allowed || !ipLimit.allowed) {
    const retryAfterSeconds = Math.max(
      userLimit.retryAfterSeconds,
      ipLimit.retryAfterSeconds
    );
    return NextResponse.json(
      { error: "Too many MFA attempts. Please try again later." },
      {
        status: 429,
        headers: { ...noStoreHeaders, "Retry-After": String(retryAfterSeconds) },
      }
    );
  }

  const { data: factorList, error: factorListError } =
    await supabase.auth.mfa.listFactors();
  if (factorListError) {
    return NextResponse.json(
      { error: "Unable to verify authenticator code. Please try again." },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const factor = factorList.all.find(
    (listedFactor) =>
      listedFactor.id === parsed.data.factorId &&
      listedFactor.factor_type === "totp"
  );
  if (!factor) {
    return NextResponse.json(
      { error: "Invalid authenticator code. Please try again." },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const { data: challenge, error: challengeError } =
    await supabase.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError || !challenge) {
    return NextResponse.json(
      { error: "Invalid authenticator code. Please try again." },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId: factor.id,
    challengeId: challenge.id,
    code: parsed.data.code,
  });
  if (verifyError) {
    return NextResponse.json(
      { error: "Invalid authenticator code. Please try again." },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const { data: isAdmin, error: isAdminError } = await supabase.rpc("is_admin");
  if (isAdminError) {
    return NextResponse.json(
      { error: "Unable to verify admin access." },
      { status: 500, headers: noStoreHeaders }
    );
  }
  if (!isAdmin) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: noStoreHeaders }
    );
  }

  return NextResponse.json(
    { ok: true, redirectTo: getAdminNextPath(parsed.data.next) },
    { headers: noStoreHeaders }
  );
}
