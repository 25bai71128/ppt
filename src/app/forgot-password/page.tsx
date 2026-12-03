"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          captchaToken: captchaToken || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(json.error || "Unable to send reset request. Please try again.");
        return;
      }
      setMessage(
        json.message || "If an account exists for that email, a reset link has been sent."
      );
    } catch {
      setError("Network error while sending reset request.");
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
          Reset Password
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          Enter your portal account email address to request a password reset link.
        </p>

        {error && (
          <AlertBanner id="forgot-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        {message && (
          <AlertBanner id="forgot-status" variant="success" className="mt-4">
            {message}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="forgot-email"
              className="block text-sm font-medium text-[var(--ink-navy)]"
            >
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              aria-describedby={error ? "forgot-error" : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>

          <TurnstileWidget onToken={setCaptchaToken} resetKey={captchaResetKey} />

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {loading ? "Sending..." : "Send reset link"}
          </button>
        </form>

        <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-sm text-[var(--muted-soft)]">
          <Link href="/login" className="text-[var(--indigo)] underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
