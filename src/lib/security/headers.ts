import { getPublicEnv } from "@/lib/env";

export function buildContentSecurityPolicy(nonce: string): string {
  const { supabaseUrl, turnstileSiteKey } = getPublicEnv();
  const supabaseOrigin = new URL(supabaseUrl).origin;
  const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const turnstileScript = turnstileSiteKey ? " https://challenges.cloudflare.com" : "";
  const turnstileFrame = turnstileSiteKey ? " frame-src https://challenges.cloudflare.com;" : "";

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${devEval}${turnstileScript}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(turnstileFrame ? [turnstileFrame.trim().replace(/;$/, "")] : []),
  ].join("; ");
}

export function applySecurityHeaders(
  headers: Headers,
  pathname: string,
  nonce: string
): void {
  headers.set("Content-Security-Policy", buildContentSecurityPolicy(nonce));
  headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains"
  );
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set(
    "Referrer-Policy",
    pathname.startsWith("/admin") ? "no-referrer" : "strict-origin-when-cross-origin"
  );
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );
}
