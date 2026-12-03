import { afterEach, describe, expect, it, vi } from "vitest";
import { buildContentSecurityPolicy } from "@/lib/security/headers";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Content Security Policy", () => {
  it("allows eval only in development for React debugging", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

    const policy = buildContentSecurityPolicy("test-nonce");

    expect(policy).toContain(
      "script-src 'self' 'nonce-test-nonce' 'unsafe-eval'"
    );
  });

  it("does not allow eval in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

    const policy = buildContentSecurityPolicy("test-nonce");

    expect(policy).toContain("script-src 'self' 'nonce-test-nonce'");
    expect(policy).not.toContain("'unsafe-eval'");
  });
});
