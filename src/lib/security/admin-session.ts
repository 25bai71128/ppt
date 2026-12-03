import type { SupabaseClient } from "@supabase/supabase-js";

const EIGHT_HOURS_SECONDS = 8 * 60 * 60;
const TEN_MINUTES_SECONDS = 10 * 60;

export interface AdminContext {
  userId: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  hasAdminAccount: boolean;
  aal: string;
  sessionExpired: boolean;
  recentlyReauthenticated: boolean;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    return JSON.parse(payloadJson) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function getAdminContext(
  supabase: SupabaseClient
): Promise<AdminContext | null> {
  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();

  if (userErr || !user) {
    return null;
  }

  const [{ data: hasAccount }, { data: isAdmin }, { data: isSuperAdmin }, { data: sessionData }] =
    await Promise.all([
      supabase.rpc("has_admin_account"),
      supabase.rpc("is_admin"),
      supabase.rpc("is_super_admin"),
      supabase.auth.getSession(),
    ]);

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const aal = aalData?.currentLevel ?? "aal1";

  const accessToken = sessionData.session?.access_token;
  let sessionExpired = !accessToken;
  let recentlyReauthenticated = false;

  if (accessToken) {
    const payload = decodeJwtPayload(accessToken);
    const nowSec = Math.floor(Date.now() / 1000);

    // Check max 8h admin session lifetime using authenticated AMR timestamps.
    const amr = Array.isArray(payload?.amr)
      ? payload.amr.filter(
          (entry): entry is Record<string, unknown> =>
            typeof entry === "object" && entry !== null
        )
      : [];

    const timestamps = amr
      .map((entry) => entry.timestamp)
      .filter(
        (timestamp): timestamp is number =>
          typeof timestamp === "number" &&
          Number.isSafeInteger(timestamp) &&
          timestamp > 0 &&
          timestamp <= nowSec
      );

    const latestMfaSec = amr
      .filter((entry) => entry.method === "totp")
      .map((entry) => entry.timestamp)
      .filter(
        (timestamp): timestamp is number =>
          typeof timestamp === "number" &&
          Number.isSafeInteger(timestamp) &&
          timestamp > 0 &&
          timestamp <= nowSec
      )
      .reduce((latest, timestamp) => Math.max(latest, timestamp), 0);

    const earliestSignInSec =
      timestamps.length > 0 ? Math.min(...timestamps) : null;

    if (
      earliestSignInSec === null ||
      nowSec - earliestSignInSec > EIGHT_HOURS_SECONDS
    ) {
      sessionExpired = true;
    }

    if (
      aal === "aal2" &&
      latestMfaSec > 0 &&
      nowSec - latestMfaSec <= TEN_MINUTES_SECONDS
    ) {
      recentlyReauthenticated = true;
    }
  }

  return {
    userId: user.id,
    hasAdminAccount: Boolean(hasAccount),
    isAdmin: Boolean(isAdmin) && aal === "aal2" && !sessionExpired,
    isSuperAdmin: Boolean(isSuperAdmin) && aal === "aal2" && !sessionExpired,
    aal,
    sessionExpired,
    recentlyReauthenticated,
  };
}
