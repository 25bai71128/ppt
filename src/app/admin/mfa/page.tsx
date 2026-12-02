"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { AlertBanner } from "@/components/ui/AlertBanner";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

function AdminMfaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next") || "/admin");

  const [loading, setLoading] = useState(true);
  const [authorizedAdmin, setAuthorizedAdmin] = useState(false);
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enrollData, setEnrollData] = useState<{
    factorId: string;
    qrSvgDataUrl: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createBrowserSupabaseClient();
      const { data: userRes } = await supabase.auth.getUser();
      if (!userRes.user) {
        router.replace(`/login?next=${encodeURIComponent("/admin/mfa")}`);
        return;
      }

      const { data: isListed } = await supabase.rpc("has_admin_account");
      if (!active) return;

      if (!isListed) {
        setAuthorizedAdmin(false);
        setLoading(false);
        return;
      }

      setAuthorizedAdmin(true);
      const { data: factorList } = await supabase.auth.mfa.listFactors();
      const verified = (factorList?.totp ?? []).filter(
        (f) => f.status === "verified"
      );
      setFactors(verified);

      if (verified.length === 0) {
        const { data: enrolled, error: enrollErr } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "Organiser Authenticator",
        });
        if (!active) return;
        if (enrollErr || !enrolled) {
          setError(enrollErr?.message || "Unable to initialize MFA enrollment.");
        } else {
          setEnrollData({
            factorId: enrolled.id,
            qrSvgDataUrl: enrolled.totp.qr_code,
            secret: enrolled.totp.secret,
          });
        }
      }

      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const factorId = enrollData?.factorId ?? factors[0]?.id;
    if (!factorId) {
      setError("No TOTP factor available.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (chErr || !challenge) {
        setError(chErr?.message || "Failed to start MFA challenge.");
        return;
      }

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verErr) {
        setError("Invalid authenticator code. Please try again.");
        return;
      }

      const target = nextPath.startsWith("/admin") ? nextPath : "/admin";
      router.push(target);
      router.refresh();
    } catch {
      setError("Error verifying TOTP code.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mx-auto max-w-md px-3 py-10 sm:px-6"
      >
        <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Admin MFA Verification
          </h1>
          <p className="mt-2 text-sm text-[var(--muted-soft)]">
            Checking admin MFA status...
          </p>
        </div>
      </div>
    );
  }

  if (!authorizedAdmin) {
    return (
      <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Unauthorised
          </h1>
          <AlertBanner variant="error" className="mt-4">
            <p>This account does not have admin privileges.</p>
          </AlertBanner>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          {enrollData ? "Enrol Admin TOTP MFA" : "Admin MFA Verification"}
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          {enrollData
            ? "Scan this QR code with your authenticator app and enter the 6-digit code. Store backup access offline."
            : "Enter the 6-digit code from your authenticator app to unlock admin access (AAL2) or refresh your 10-minute re-authentication window."}
        </p>

        {error && (
          <AlertBanner id="mfa-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        {enrollData && (
          <div className="mt-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-4 text-center">
            {/* qr_code from Supabase Auth MFA enroll is a local data:image/svg+xml URI */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={enrollData.qrSvgDataUrl}
              alt="TOTP authenticator QR code"
              className="mx-auto h-44 w-44 rounded bg-white p-2"
            />
            <p className="mt-3 text-xs text-[var(--muted-soft)]">Manual setup key:</p>
            <code className="mt-1 block break-all rounded border border-[var(--border-subtle)] bg-white px-2 py-1 font-mono text-xs text-[var(--ink-navy)]">
              {enrollData.secret}
            </code>
          </div>
        )}

        <form onSubmit={handleVerify} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="totp-code"
              className="block text-sm font-medium text-[var(--ink-navy)]"
            >
              6-digit Authenticator Code
            </label>
            <input
              id="totp-code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
              aria-describedby={error ? "totp-hint mfa-error" : "totp-hint"}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-base tracking-widest text-[var(--ink-navy)]"
            />
            <p id="totp-hint" className="mt-1 text-xs text-[var(--muted-soft)]">
              Enter the current 6-digit code from your authenticator app.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Verify & Continue"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AdminMfaPage() {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          className="mx-auto max-w-md px-3 py-10 sm:px-6"
        >
          <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
              Admin MFA Verification
            </h1>
            <p className="mt-2 text-sm text-[var(--muted-soft)]">Loading MFA...</p>
          </div>
        </div>
      }
    >
      <AdminMfaContent />
    </Suspense>
  );
}
