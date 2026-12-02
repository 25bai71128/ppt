"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to grant admin role.");
        return;
      }
      setTargetUserId("");
      setSuccess("Admin role granted and audited.");
      router.refresh();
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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to revoke admin role.");
        return;
      }
      setRevokeId("");
      setSuccess("Admin role revoked and audited.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {!recentlyReauthenticated && (
        <div className="rounded-lg border border-[#F3D08A] bg-[#FEF7E6] p-4 text-xs text-[#8A5A0B]">
          Managing admin roles requires MFA re-authentication within the last 10 minutes.{" "}
          <Link href="/admin/mfa?next=/admin/admins" className="font-semibold text-[#4338CA] underline">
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

      <form onSubmit={handleGrant} className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#17243A]">Grant Admin Role</h2>
        <p className="text-xs text-[#4B5565]">
          Target user must already have a verified Supabase Auth account. They must enrol TOTP MFA
          on first admin sign-in.
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            required
            placeholder="Target User UUID"
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            className="flex-1 min-w-64 rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "admin" | "super_admin")}
            className="rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
          >
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
          >
            Grant Role
          </button>
        </div>
      </form>

      <form onSubmit={handleRevoke} className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#B42318]">Revoke Admin Role</h2>
        <p className="text-xs text-[#4B5565]">
          Database enforces keeping at least two Super Admins at all times.
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            required
            placeholder="Target User UUID"
            value={revokeId}
            onChange={(e) => setRevokeId(e.target.value)}
            className="flex-1 min-w-64 rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[#B42318] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            Revoke Role
          </button>
        </div>
      </form>
    </div>
  );
}
