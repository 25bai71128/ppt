import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const enrollSchema = z.object({}).strict();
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

  if (!enrollSchema.safeParse(body).success) {
    return NextResponse.json(
      { error: "Invalid request payload" },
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
      `admin_mfa_enroll:user:${user.id}`,
      RATE_LIMITS.login.limit,
      RATE_LIMITS.login.windowSeconds
    ),
    enforceRateLimit(
      `admin_mfa_enroll:ip:${ip}`,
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
      { error: "Too many MFA enrollment attempts. Please try again later." },
      {
        status: 429,
        headers: { ...noStoreHeaders, "Retry-After": String(retryAfterSeconds) },
      }
    );
  }

  const { data: factors, error: factorListError } =
    await supabase.auth.mfa.listFactors();
  if (factorListError) {
    return NextResponse.json(
      { error: "Unable to check MFA status. Please try again." },
      { status: 500, headers: noStoreHeaders }
    );
  }

  if ((factors.totp ?? []).some((factor) => factor.status === "verified")) {
    return NextResponse.json(
      { error: "MFA is already configured. Verify your authenticator code." },
      { status: 409, headers: noStoreHeaders }
    );
  }

  for (const factor of factors.all.filter(
    (listedFactor) =>
      listedFactor.factor_type === "totp" &&
      listedFactor.status === "unverified"
  )) {
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({
      factorId: factor.id,
    });
    if (unenrollError) {
      return NextResponse.json(
        { error: "Unable to restart MFA enrollment. Please try again." },
        { status: 500, headers: noStoreHeaders }
      );
    }
  }

  const { data: enrollment, error: enrollmentError } =
    await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Organiser Authenticator",
    });
  if (enrollmentError || !enrollment) {
    return NextResponse.json(
      { error: "Unable to initialize MFA enrollment. Please try again." },
      { status: 500, headers: noStoreHeaders }
    );
  }

  return NextResponse.json(
    {
      factorId: enrollment.id,
      qrSvgDataUrl: enrollment.totp.qr_code,
      secret: enrollment.totp.secret,
    },
    { headers: noStoreHeaders }
  );
}
