"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store",
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(result.error || "Unable to update password.");
        return;
      }
      setDone(true);
    } catch {
      setError("Error updating password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Choose New Password
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          Set a new password for your hackathon portal account.
        </p>

        {error && (
          <AlertBanner id="reset-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        {done ? (
          <div className="mt-4 space-y-4">
            <AlertBanner id="reset-success" variant="success">
              Password updated.
            </AlertBanner>
            <Link
              href="/dashboard"
              className="inline-flex w-full justify-center rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95"
            >
              Continue to dashboard
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="new-pw"
                className="block text-sm font-medium text-[var(--ink-navy)]"
              >
                New Password
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                aria-describedby={error ? "new-pw-hint reset-error" : "new-pw-hint"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
              />
              <p id="new-pw-hint" className="mt-1 text-xs text-[var(--muted-soft)]">
                Minimum 10 characters.
              </p>
            </div>

            <div>
              <label
                htmlFor="confirm-pw"
                className="block text-sm font-medium text-[var(--ink-navy)]"
              >
                Confirm Password
              </label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                aria-describedby={error ? "reset-error" : undefined}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {loading ? "Saving..." : "Update password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
