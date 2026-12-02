"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { TurnstileWidget } from "@/components/TurnstileWidget";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next") || "/dashboard";
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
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
      const json = (await res.json()) as { error?: string; redirectTo?: string };
      if (!res.ok) {
        setError(json.error || "Invalid email or password");
        return;
      }
      router.push(json.redirectTo || "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-[#17243A]">Sign in</h1>
        <p className="mt-2 text-sm text-[#4B5565]">
          Sign in with your team leader or organiser credentials.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-[#17243A]">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#17243A]"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-[#17243A]">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#17243A]"
            />
          </div>

          <TurnstileWidget onToken={setCaptchaToken} />

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[#4338CA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="mt-6 flex flex-wrap justify-between gap-2 text-sm text-[#4B5565]">
          <Link href="/forgot-password" className="text-[#4338CA] underline">
            Forgot password?
          </Link>
          <Link href="/verify-email" className="text-[#4338CA] underline">
            Resend verification
          </Link>
        </div>

        <p className="mt-4 text-center text-sm text-[#4B5565]">
          New team leader?{" "}
          <Link href="/register" className="font-semibold text-[#4338CA] underline">
            Create account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-12 text-sm text-[#4B5565]">Loading sign-in form...</div>}>
      <LoginForm />
    </Suspense>
  );
}
