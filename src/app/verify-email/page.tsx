"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { sanitizeNextPath } from "@/lib/security/redirect";

function VerifyEmailForm() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleResend(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next: nextPath }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(json.error || "Unable to resend verification email.");
        return;
      }
      setMessage(
        json.message ||
          "If that account is pending verification, a new verification email has been sent."
      );
    } catch {
      setError("Network error while sending request.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Email Verification
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          Verify your email address via your inbox link before registering a team or
          uploading a presentation deck.
        </p>

        {error && (
          <AlertBanner id="verify-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        {message && (
          <AlertBanner id="verify-status" variant="success" className="mt-4">
            {message}
          </AlertBanner>
        )}

        <form onSubmit={handleResend} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="verify-email"
              className="block text-sm font-medium text-[var(--ink-navy)]"
            >
              Leader Email
            </label>
            <input
              id="verify-email"
              type="email"
              required
              autoComplete="email"
              aria-describedby={error ? "verify-error" : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {loading ? "Sending..." : "Resend verification link"}
          </button>
        </form>

        <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-[var(--border-subtle)] pt-4 text-sm">
          <Link
            href={`/login?next=${encodeURIComponent(nextPath)}`}
            className="font-semibold text-[var(--indigo)] underline"
          >
            Return to sign in
          </Link>
          <Link href="/login" className="text-[var(--muted-soft)] underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-3 py-10 text-sm text-[var(--muted-soft)] sm:px-6">
          Loading verification form...
        </div>
      }
    >
      <VerifyEmailForm />
    </Suspense>
  );
}
