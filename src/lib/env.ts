export function getPublicEnv() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }

  return {
    supabaseUrl,
    supabaseAnonKey,
    turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "",
  };
}

/**
 * Canonical public origin of the app.
 * Order: explicit APP_BASE_URL, then the URLs Netlify injects automatically
 * (DEPLOY_PRIME_URL for previews/branch deploys, URL for production),
 * then localhost for local development.
 */
function isLocalhostUrl(value: string): boolean {
  try {
    const { hostname } = new URL(value);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

/**
 * APP_BASE_URL, unless it is a localhost placeholder while the app is deployed
 * (i.e. Netlify provided a real, non-localhost URL for this deploy).
 */
function configuredAppBaseUrl(): string | undefined {
  const value = process.env.APP_BASE_URL;
  if (!value) return undefined;
  const deployedUrl = [process.env.URL, process.env.DEPLOY_PRIME_URL].find(
    (u) => u && !isLocalhostUrl(u)
  );
  if (deployedUrl && isLocalhostUrl(value)) return undefined;
  return value;
}

export function getAppBaseUrl(): string {
  const configured = configuredAppBaseUrl();
  if (configured) return configured;
  const isProduction = process.env.CONTEXT === "production";
  const netlifyUrl = isProduction
    ? process.env.URL
    : process.env.DEPLOY_PRIME_URL || process.env.URL;
  return netlifyUrl || "http://localhost:3000";
}

/** Every origin the app is legitimately served from (used for CSRF Origin checks). */
export function getTrustedOrigins(): string[] {
  const candidates = [
    configuredAppBaseUrl(),
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.DEPLOY_URL,
    getAppBaseUrl(),
  ];
  const origins = new Set<string>();
  for (const value of candidates) {
    if (!value) continue;
    try {
      origins.add(new URL(value).origin);
    } catch {
      // ignore malformed values
    }
  }
  return [...origins];
}

export function allowUnscannedUploads(): boolean {
  return process.env.ALLOW_UNSCANNED_UPLOADS === "true";
}
