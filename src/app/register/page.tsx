"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { sanitizeNextPath } from "@/lib/security/redirect";

function RegisterForm() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          captchaToken: captchaToken || undefined,
          next: nextPath,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(json.error || "Unable to complete registration. Please check your details and try again.");
        return;
      }
      setSuccessMsg(
        json.message ||
          "Check your inbox for the verification link before registering your team."
      );
    } catch {
      setError("Network error while creating your account. Please try again.");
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
          Leader Registration
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          Only the team leader creates a portal account. Add your 2–4 member roster on
          the dashboard after verifying your email.
        </p>

        {error && (
          <AlertBanner id="register-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        {successMsg ? (
          <AlertBanner
            id="register-success"
            variant="success"
            title="Verification required"
            className="mt-6"
          >
            <p>{successMsg}</p>
            <div className="mt-3 flex flex-wrap gap-4">
              <Link
                href={`/verify-email?next=${encodeURIComponent(nextPath)}`}
                className="font-semibold text-[var(--indigo)] underline"
              >
                Resend verification email
              </Link>
              <Link
                href={`/login?next=${encodeURIComponent(nextPath)}`}
                className="font-semibold text-[var(--ink-navy)] underline"
              >
                Go to sign in
              </Link>
            </div>
          </AlertBanner>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="reg-email"
                className="block text-sm font-medium text-[var(--ink-navy)]"
              >
                Leader Email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                aria-describedby={error ? "register-error" : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
              />
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="block text-sm font-medium text-[var(--ink-navy)]"
              >
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                aria-describedby={error ? "reg-password-hint register-error" : "reg-password-hint"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
              />
              <p id="reg-password-hint" className="mt-1 text-xs text-[var(--muted-soft)]">
                Use at least 10 characters.
              </p>
            </div>

            <div>
              <label
                htmlFor="reg-confirm"
                className="block text-sm font-medium text-[var(--ink-navy)]"
              >
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                aria-describedby={error ? "register-error" : undefined}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
              />
            </div>

            <TurnstileWidget onToken={setCaptchaToken} resetKey={captchaResetKey} />

            <p className="text-xs leading-relaxed text-[var(--muted-soft)]">
              By creating an account, you confirm you are 18+ and agree to our{" "}
              <Link href="/privacy" className="text-[var(--indigo)] underline">
                Privacy Notice
              </Link>{" "}
              and{" "}
              <Link href="/terms" className="text-[var(--indigo)] underline">
                Terms
              </Link>
              .
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {loading ? "Creating account..." : "Create leader account"}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-sm text-[var(--muted-soft)]">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-[var(--indigo)] underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-3 py-10 text-sm text-[var(--muted-soft)] sm:px-6">
          Loading registration form...
        </div>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
