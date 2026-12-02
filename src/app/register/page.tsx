"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { TurnstileWidget } from "@/components/TurnstileWidget";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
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
        }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(json.error || "Unable to register.");
        return;
      }
      setSuccessMsg(
        json.message ||
          "Check your inbox for the verification link before registering your team."
      );
    } catch {
      setError("Network error while registering. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-[#17243A]">Leader Registration</h1>
        <p className="mt-2 text-sm text-[#4B5565]">
          Only the team leader creates a portal account. Teammates are added on your
          dashboard after you verify your email.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]"
          >
            {error}
          </div>
        )}

        {successMsg ? (
          <div
            role="status"
            className="mt-6 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-sm text-[#0F6E4A]"
          >
            <p className="font-semibold">Verification required</p>
            <p className="mt-1">{successMsg}</p>
            <div className="mt-4 flex gap-3">
              <Link
                href="/verify-email"
                className="font-semibold text-[#4338CA] underline"
              >
                Resend verification email
              </Link>
              <Link href="/login" className="font-semibold text-[#17243A] underline">
                Go to sign in
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reg-email" className="block text-sm font-medium text-[#17243A]">
                Leader Email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#17243A]"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-medium text-[#17243A]">
                Password (minimum 10 characters)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#17243A]"
              />
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-sm font-medium text-[#17243A]">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#17243A]"
              />
            </div>

            <TurnstileWidget onToken={setCaptchaToken} />

            <p className="text-xs text-[#4B5565]">
              By creating an account, you confirm you are 18+ and agree to our{" "}
              <Link href="/privacy" className="text-[#4338CA] underline">
                Privacy Notice
              </Link>{" "}
              and{" "}
              <Link href="/terms" className="text-[#4338CA] underline">
                Terms
              </Link>
              .
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-[#4338CA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
            >
              {loading ? "Creating account..." : "Create leader account"}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-[#4B5565]">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-[#4338CA] underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
