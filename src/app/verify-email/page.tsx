"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

export default function VerifyEmailPage() {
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
        body: JSON.stringify({ email }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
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
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-[#17243A]">Email Verification</h1>
        <p className="mt-2 text-sm text-[#4B5565]">
          Your email must be verified before you can create a team or submit a deck.
          Once verified via your inbox link, continue to your dashboard.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]"
          >
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-sm text-[#0F6E4A]"
          >
            {message}
          </div>
        )}

        <form onSubmit={handleResend} className="mt-6 space-y-4">
          <div>
            <label htmlFor="verify-email" className="block text-sm font-medium text-[#17243A]">
              Leader Email
            </label>
            <input
              id="verify-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#17243A]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[#4338CA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
          >
            {loading ? "Sending..." : "Resend verification link"}
          </button>
        </form>

        <div className="mt-6 flex justify-between text-sm">
          <Link href="/dashboard" className="font-semibold text-[#4338CA] underline">
            Go to dashboard
          </Link>
          <Link href="/login" className="text-[#4B5565] underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
