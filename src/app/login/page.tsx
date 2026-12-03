"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { sanitizeNextPath } from "@/lib/security/redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next") || "/dashboard";
  const safeNext = sanitizeNextPath(nextParam);
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    callbackError ? "Verification link is invalid or expired. Please try again." : null
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          captchaToken: captchaToken || undefined,
          next: nextParam,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(json.error || "Invalid email or password");
        return;
      }
      router.push(json.redirectTo || "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in. Check your connection and try again.");
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaResetKey((current) => current + 1);
    }
  }

  return (
    <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Sign in
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          Sign in with your team leader account or organiser credentials.
        </p>

        {error && (
          <AlertBanner id="login-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-[var(--ink-navy)]"
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              aria-describedby={error ? "login-error" : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-[var(--ink-navy)]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              aria-describedby={error ? "login-error" : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>

          <TurnstileWidget onToken={setCaptchaToken} resetKey={captchaResetKey} />

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="mt-6 flex flex-wrap justify-between gap-2 text-sm text-[var(--muted-soft)]">
          <Link href="/forgot-password" className="text-[var(--indigo)] underline">
            Forgot password?
          </Link>
          <Link
            href={`/verify-email?next=${encodeURIComponent(safeNext)}`}
            className="text-[var(--indigo)] underline"
          >
            Resend verification
          </Link>
        </div>

        <p className="mt-4 border-t border-[var(--border-subtle)] pt-4 text-center text-sm text-[var(--muted-soft)]">
          New team leader?{" "}
          <Link
            href={`/register?next=${encodeURIComponent(safeNext)}`}
            className="font-semibold text-[var(--indigo)] underline"
          >
            Create leader account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-3 py-10 text-sm text-[var(--muted-soft)] sm:px-6">
          Loading sign-in form...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
