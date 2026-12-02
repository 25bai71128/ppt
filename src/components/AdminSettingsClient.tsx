"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface SettingRow {
  key: string;
  value: unknown;
}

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

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: typedValue }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Unable to update ${key}`);
        return;
      }
      setSuccess(`Updated ${key}`);
      router.refresh();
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
        <div className="rounded-lg border border-[#F3D08A] bg-[#FEF7E6] p-4 text-xs text-[#8A5A0B]">
          Deadline, file-limit, and results-visibility changes require MFA re-authentication within
          the last 10 minutes.{" "}
          <Link href="/admin/mfa?next=/admin/settings" className="font-semibold text-[#4338CA] underline">
            Re-authenticate now →
          </Link>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-sm text-[#0F6E4A]">
          {success}
        </div>
      )}

      {Object.keys(values).map((key) => {
        const disabled = superOnlyKeys.has(key) && !isSuperAdmin;
        return (
          <form
            key={key}
            onSubmit={(e) => saveSetting(e, key)}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
          >
            <div className="min-w-64 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-[#4B5565]">
                {key} {superOnlyKeys.has(key) ? "(Super Admin)" : "(Admin)"}
              </label>
              {key === "results_visible" ? (
                <select
                  disabled={disabled}
                  value={values[key]}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F6F8FB]"
                >
                  <option value="true">true (participants see Selected/Rejected)</option>
                  <option value="false">false (hold as Under Review)</option>
                </select>
              ) : (
                <input
                  type="text"
                  disabled={disabled}
                  value={values[key]}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm disabled:bg-[#F6F8FB]"
                />
              )}
            </div>
            <button
              type="submit"
              disabled={disabled || busyKey === key}
              className="rounded-md bg-[#4338CA] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
            >
              {busyKey === key ? "Saving..." : "Save"}
            </button>
          </form>
        );
      })}
    </div>
  );
}
