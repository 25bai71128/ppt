"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";

interface SettingRow {
  key: string;
  value: unknown;
}

const SETTING_META: Record<string, { label: string; hint?: string }> = {
  event_name: { label: "Event Name" },
  event_tagline: { label: "Event Tagline" },
  event_timezone: {
    label: "Event Timezone",
    hint: "Server timezone identifier (e.g. Asia/Kolkata)",
  },
  registration_opens_at: {
    label: "Registration Opens At (UTC ISO)",
    hint: "Enforced against server clock in Asia/Kolkata",
  },
  registration_closes_at: {
    label: "Registration Closes At (UTC ISO)",
    hint: "Enforced against server clock in Asia/Kolkata",
  },
  submission_closes_at: {
    label: "Submission Deadline (UTC ISO)",
    hint: "Enforced against server clock in Asia/Kolkata",
  },
  max_file_bytes: {
    label: "Max Deck File Size (Bytes)",
    hint: "26214400 bytes equals 25 MB",
  },
  results_visible: { label: "Results Visible to Participants" },
};

export function AdminSettingsClient({
  settings,
  isSuperAdmin,
  recentlyReauthenticated,
}: {
  settings: SettingRow[];
  isSuperAdmin: boolean;
  recentlyReauthenticated: boolean;
}) {
  const router = useRouter();
  const initialMap = new Map(settings.map((s) => [s.key, s.value]));

  const [values, setValues] = useState<Record<string, string>>({
    event_name: String(initialMap.get("event_name") ?? ""),
    event_tagline: String(initialMap.get("event_tagline") ?? ""),
    event_timezone: String(initialMap.get("event_timezone") ?? "Asia/Kolkata"),
    registration_opens_at: String(initialMap.get("registration_opens_at") ?? ""),
    registration_closes_at: String(initialMap.get("registration_closes_at") ?? ""),
    submission_closes_at: String(initialMap.get("submission_closes_at") ?? ""),
    max_file_bytes: String(initialMap.get("max_file_bytes") ?? 26214400),
    results_visible: String(initialMap.get("results_visible") ?? true),
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function saveSetting(e: FormEvent, key: string) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusyKey(key);

    let typedValue: string | number | boolean = values[key];
    if (key === "max_file_bytes") typedValue = Number(values[key]);
    if (key === "results_visible") typedValue = values[key] === "true";

    const displayLabel = SETTING_META[key]?.label ?? key;

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: typedValue }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Unable to update ${displayLabel}.`);
        return;
      }
      setSuccess(`Updated ${displayLabel}.`);
      router.refresh();
    } catch {
      setError(`Network error while updating ${displayLabel}.`);
    } finally {
      setBusyKey(null);
    }
  }

  const superOnlyKeys = new Set([
    "registration_opens_at",
    "registration_closes_at",
    "submission_closes_at",
    "max_file_bytes",
    "results_visible",
  ]);

  return (
    <div className="space-y-4">
      {!recentlyReauthenticated && isSuperAdmin && (
        <AlertBanner variant="warning">
          <span>
            Deadline, file-limit, and results-visibility changes require MFA
            re-authentication within the last 10 minutes.{" "}
          </span>
          <Link
            href="/admin/mfa?next=/admin/settings"
            className="font-semibold text-[var(--indigo)] underline"
          >
            Re-authenticate now →
          </Link>
        </AlertBanner>
      )}

      {error && (
        <AlertBanner id="settings-error" variant="error">
          {error}
        </AlertBanner>
      )}
      {success && (
        <AlertBanner id="settings-success" variant="success">
          {success}
        </AlertBanner>
      )}

      {Object.keys(values).map((key) => {
        const requiresReauth =
          superOnlyKeys.has(key) && isSuperAdmin && !recentlyReauthenticated;
        const disabled =
          (superOnlyKeys.has(key) && !isSuperAdmin) ||
          requiresReauth ||
          busyKey !== null;
        const meta = SETTING_META[key] ?? { label: key };
        const inputId = `setting-${key}`;
        const hintId = meta.hint ? `setting-hint-${key}` : undefined;

        return (
          <form
            key={key}
            onSubmit={(e) => saveSetting(e, key)}
            className="flex flex-col gap-3 rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:flex-row sm:items-end"
          >
            <div className="min-w-0 w-full sm:flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor={inputId}
                  className="block text-xs font-bold text-[var(--ink-navy)]"
                >
                  {meta.label}{" "}
                  <span className="font-semibold text-[var(--muted-soft)]">
                    {superOnlyKeys.has(key) ? "(Super Admin)" : "(Admin)"}
                  </span>
                </label>
                <span className="font-mono text-[11px] text-[var(--muted-soft)]">
                  {key}
                </span>
              </div>
              {key === "results_visible" ? (
                <select
                  id={inputId}
                  disabled={disabled}
                  value={values[key]}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                  className="mt-1.5 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)] disabled:bg-[var(--bg-soft)]"
                >
                  <option value="true">
                    Visible (participants see Selected/Rejected)
                  </option>
                  <option value="false">Hidden (hold status as Under Review)</option>
                </select>
              ) : (
                <input
                  id={inputId}
                  type="text"
                  disabled={disabled}
                  aria-describedby={hintId}
                  value={values[key]}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                  className="mt-1.5 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-sm text-[var(--ink-navy)] disabled:bg-[var(--bg-soft)]"
                />
              )}
              {meta.hint && (
                <p id={hintId} className="mt-1 text-xs text-[var(--muted-soft)]">
                  {meta.hint}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={disabled}
              className="w-full rounded-md bg-[var(--indigo)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:w-auto"
            >
              {busyKey === key ? "Saving..." : "Save"}
            </button>
          </form>
        );
      })}
    </div>
  );
}
