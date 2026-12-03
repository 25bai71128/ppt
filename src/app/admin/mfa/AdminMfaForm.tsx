"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";

type Enrollment = {
  factorId: string;
  qrSvgDataUrl: string;
  secret: string;
};

function readErrorMessage(value: unknown): string | null {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }

  return null;
}

function isEnrollment(value: unknown): value is Enrollment {
  return (
    typeof value === "object" &&
    value !== null &&
    "factorId" in value &&
    typeof value.factorId === "string" &&
    "qrSvgDataUrl" in value &&
    typeof value.qrSvgDataUrl === "string" &&
    "secret" in value &&
    typeof value.secret === "string"
  );
}

function isAdminPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === "/admin" || value.startsWith("/admin/")) &&
    !value.includes("\\")
  );
}

export default function AdminMfaForm({
  verifiedFactorId,
  nextPath,
}: {
  verifiedFactorId: string | null;
  nextPath: string;
}) {
  const router = useRouter();
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [enrollmentError, setEnrollmentError] = useState<string | null>(null);
  const [restartRequired, setRestartRequired] = useState(false);
  const [restartRequested, setRestartRequested] = useState(false);
  const [enrollmentPending, setEnrollmentPending] = useState(false);
  const [retryEnrollment, setRetryEnrollment] = useState(0);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const factorId = verifiedFactorId ?? enrollment?.factorId ?? null;

  useEffect(() => {
    if (verifiedFactorId) return;

    let active = true;
    async function enroll() {
      setEnrollmentPending(true);
      setEnrollmentError(null);
      setRestartRequired(false);
      try {
        const response = await fetch("/api/admin/mfa/enroll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restart: restartRequested }),
          cache: "no-store",
        });
        const result: unknown = await response.json().catch(() => null);

        if (!response.ok) {
          if (
            typeof result === "object" &&
            result !== null &&
            "restartRequired" in result &&
            result.restartRequired === true
          ) {
            setRestartRequired(true);
          }
          throw new Error(
            readErrorMessage(result) ?? "Unable to initialize MFA enrollment."
          );
        }

        if (!isEnrollment(result)) {
          throw new Error("Unable to initialize MFA enrollment.");
        }

        if (active) {
          setEnrollment(result);
        }
      } catch (enrollError) {
        if (active) {
          setEnrollmentError(
            enrollError instanceof Error
              ? enrollError.message
              : "Unable to initialize MFA enrollment."
          );
        }
      } finally {
        if (active) setEnrollmentPending(false);
      }
    }

    void enroll();
    return () => {
      active = false;
    };
  }, [retryEnrollment, restartRequested, verifiedFactorId]);

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId) return;

    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factorId, code: code.trim(), next: nextPath }),
        cache: "no-store",
      });
      const result: unknown = await response.json();

      if (!response.ok) {
        setError(readErrorMessage(result) ?? "Unable to verify authenticator code.");
        return;
      }

      if (
        typeof result !== "object" ||
        result === null ||
        !("redirectTo" in result) ||
        !isAdminPath(result.redirectTo)
      ) {
        setError("Unable to verify authenticator code.");
        return;
      }

      router.replace(result.redirectTo);
      router.refresh();
    } catch {
      setError("Unable to verify authenticator code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          {enrollment ? "Enrol Admin TOTP MFA" : "Admin MFA Verification"}
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-soft)]">
          {enrollment
            ? "Scan this QR code with your authenticator app and enter the 6-digit code. Store backup access offline."
            : "Enter the 6-digit code from your authenticator app to unlock admin access (AAL2) or refresh your 10-minute re-authentication window."}
        </p>

        {enrollment && (
          <div className="mt-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-4 text-center">
            {/* qr_code from Supabase Auth MFA enroll is a local data:image/svg+xml URI */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={enrollment.qrSvgDataUrl}
              alt="TOTP authenticator QR code"
              className="mx-auto h-44 w-44 rounded bg-white p-2"
            />
            <p className="mt-3 text-xs text-[var(--muted-soft)]">Manual setup key:</p>
            <code className="mt-1 block break-all rounded border border-[var(--border-subtle)] bg-white px-2 py-1 font-mono text-xs text-[var(--ink-navy)]">
              {enrollment.secret}
            </code>
          </div>
        )}

        {enrollmentPending && !factorId && (
          <p role="status" className="mt-4 text-sm text-[var(--muted-soft)]">
            Preparing MFA enrollment...
          </p>
        )}

        {enrollmentError && (
          <AlertBanner variant="error" className="mt-4">
            {enrollmentError}
          </AlertBanner>
        )}
        {error && (
          <AlertBanner id="mfa-error" variant="error" className="mt-4">
            {error}
          </AlertBanner>
        )}

        {enrollmentError && !enrollmentPending && !factorId && (
          <button
            type="button"
            onClick={() => {
              setRestartRequested(restartRequired);
              setRetryEnrollment((attempt) => attempt + 1);
            }}
            className="mt-4 w-full rounded-md border border-[var(--border-strong)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-page)]"
          >
            {restartRequired ? "Restart MFA setup" : "Retry enrollment"}
          </button>
        )}

        {factorId && (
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
                onChange={(event) => setCode(event.target.value)}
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
        )}
      </div>
    </div>
  );
}
