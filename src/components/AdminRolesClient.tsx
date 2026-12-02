"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";

export function AdminRolesClient({
  recentlyReauthenticated,
}: {
  recentlyReauthenticated: boolean;
}) {
  const router = useRouter();
  const [targetUserId, setTargetUserId] = useState("");
  const [role, setRole] = useState<"admin" | "super_admin">("admin");
  const [revokeId, setRevokeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_user_id: targetUserId.trim(), role }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to grant admin role.");
        return;
      }
      setTargetUserId("");
      setSuccess("Admin role granted and audited.");
      router.refresh();
    } catch {
      setError("Network error while granting admin role.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_user_id: revokeId.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to revoke admin role.");
        return;
      }
      setRevokeId("");
      setSuccess("Admin role revoked and audited.");
      router.refresh();
    } catch {
      setError("Network error while revoking admin role.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {!recentlyReauthenticated && (
        <AlertBanner variant="warning">
          <span>
            Managing admin roles requires MFA re-authentication within the last 10
            minutes.{" "}
          </span>
          <Link
            href="/admin/mfa?next=/admin/admins"
            className="font-semibold text-[var(--indigo)] underline"
          >
            Re-authenticate now →
          </Link>
        </AlertBanner>
      )}

      {error && (
        <AlertBanner id="roles-error" variant="error">
          {error}
        </AlertBanner>
      )}
      {success && (
        <AlertBanner id="roles-success" variant="success">
          {success}
        </AlertBanner>
      )}

      <form
        onSubmit={handleGrant}
        className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
            Grant Admin Role
          </h2>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            Target user must already have a verified Supabase Auth account. They must
            enrol TOTP MFA on first admin sign-in.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 w-full sm:flex-1">
            <label
              htmlFor="grant-user-id"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Target User UUID
            </label>
            <input
              id="grant-user-id"
              type="text"
              required
              placeholder="00000000-0000-0000-0000-000000000000"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-sm text-[var(--ink-navy)]"
            />
          </div>
          <div className="w-full sm:w-44">
            <label
              htmlFor="grant-role"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Role
            </label>
            <select
              id="grant-role"
              value={role}
              onChange={(e) => setRole(e.target.value as "admin" | "super_admin")}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            >
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:w-auto"
          >
            Grant Role
          </button>
        </div>
      </form>

      <form
        onSubmit={handleRevoke}
        className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--danger)]">
            Revoke Admin Role
          </h2>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            Database enforces keeping at least two Super Admins at all times.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 w-full sm:flex-1">
            <label
              htmlFor="revoke-user-id"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Target User UUID
            </label>
            <input
              id="revoke-user-id"
              type="text"
              required
              placeholder="00000000-0000-0000-0000-000000000000"
              value={revokeId}
              onChange={(e) => setRevokeId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-sm text-[var(--ink-navy)]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:w-auto"
          >
            Revoke Role
          </button>
        </div>
      </form>
    </div>
  );
}
