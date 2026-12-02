"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download } from "lucide-react";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { formatBytes, formatIst } from "@/lib/time";

interface VersionItem {
  id: string;
  version_number: number;
  original_filename: string;
  detected_type: string;
  size_bytes: number;
  scan_status: string;
  uploaded_at: string;
}

interface AdminReviewClientProps {
  submissionId: string;
  teamId: string;
  teamName: string;
  status: PortalStatus;
  rowVersion: number;
  confirmationCode: string;
  submittedAt: string | null;
  isSuperAdmin: boolean;
  recentlyReauthenticated: boolean;
  currentNote: string;
  versions: VersionItem[];
}

export function AdminReviewClient(props: AdminReviewClientProps) {
  const router = useRouter();
  const {
    submissionId,
    teamId,
    teamName,
    status,
    rowVersion,
    confirmationCode,
    submittedAt,
    isSuperAdmin,
    recentlyReauthenticated,
    currentNote,
    versions,
  } = props;

  const [note, setNote] = useState(currentNote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Super Admin override state
  const [overrideHours, setOverrideHours] = useState(24);
  const [overrideReason, setOverrideReason] = useState("");
  const [eraseReason, setEraseReason] = useState("");

  const isFinal = status === "selected" || status === "rejected";
  const canReview = !isFinal || isSuperAdmin;

  async function submitDecision(decision: "under_review" | "selected" | "rejected") {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submission_id: submissionId,
          decision,
          internal_note: note,
          expected_version: rowVersion,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to update decision.");
        if (res.status === 409) {
          router.refresh();
        }
        return;
      }
      setConfirmRejectOpen(false);
      setSuccess(`Updated status to ${decision.replace("_", " ")}.`);
      router.refresh();
    } catch {
      setError("Network error while saving review.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(versionId: string) {
    setDownloadingId(versionId);
    setError(null);
    try {
      const res = await fetch(
        `/api/submissions/download?versionId=${encodeURIComponent(versionId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as { url?: string; error?: string };
      if (res.ok && json.url) {
        window.open(json.url, "_blank", "noopener,noreferrer");
      } else {
        setError(json.error || "Unable to generate download URL.");
      }
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleGrantOverride(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team_id: teamId,
          hours: overrideHours,
          reason: overrideReason,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to grant override.");
        return;
      }
      setOverrideReason("");
      setSuccess(`Granted ${overrideHours}h override for ${teamName}.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleEraseTeam(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/erase-team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team_id: teamId,
          reason: eraseReason,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to erase team.");
        return;
      }
      router.push("/admin/submissions");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#17243A]">{teamName}</h1>
          <p className="mt-1 text-xs text-[#4B5565]">
            Confirmation: <span className="font-mono">{confirmationCode}</span> · Submitted{" "}
            {formatIst(submittedAt)} · Version lock #{rowVersion}
          </p>
        </div>
        <StatusBadge status={status} />
      </div>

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

      {/* Versions & Secure Download */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="text-lg font-bold text-[#17243A]">Submitted File Versions</h2>
        <div className="mt-3 overflow-x-auto rounded-lg border border-[#E2E8F0]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F6F8FB] text-xs font-semibold text-[#4B5565]">
              <tr>
                <th className="px-4 py-2">Version</th>
                <th className="px-4 py-2">Filename</th>
                <th className="px-4 py-2">Size</th>
                <th className="px-4 py-2">AV Scan</th>
                <th className="px-4 py-2">Uploaded</th>
                <th className="px-4 py-2 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {versions.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-2 font-mono">v{v.version_number}</td>
                  <td className="px-4 py-2">{v.original_filename}</td>
                  <td className="px-4 py-2 text-[#4B5565]">{formatBytes(v.size_bytes)}</td>
                  <td className="px-4 py-2">
                    {v.scan_status === "skipped" || v.scan_status === "pending" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[#FEF7E6] px-2 py-0.5 text-xs font-semibold text-[#8A5A0B]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Unscanned ({v.scan_status})
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#0F6E4A]">
                        {v.scan_status}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-xs text-[#4B5565]">
                    {formatIst(v.uploaded_at)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleDownload(v.id)}
                      disabled={downloadingId === v.id}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs font-semibold text-[#4338CA] hover:bg-[#F6F8FB] disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {downloadingId === v.id ? "Preparing..." : "Download"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[#8A5A0B]">
          Warning: Files marked Unscanned should be opened only in a sandboxed viewer or on a managed device.
        </p>
      </section>

      {/* Review Decision Controls */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="text-lg font-bold text-[#17243A]">Review Decision</h2>
        <p className="mt-1 text-xs text-[#4B5565]">
          Internal notes are visible to admins only and are never included in exports or audit logs.
        </p>

        <div className="mt-4">
          <label htmlFor="internal-note" className="block text-sm font-medium text-[#17243A]">
            Internal Reviewer Note (optional)
          </label>
          <textarea
            id="internal-note"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={!canReview || busy}
            className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F6F8FB]"
          />
        </div>

        {canReview ? (
          <div className="mt-4 flex flex-wrap gap-3">
            {status !== "under_review" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("under_review")}
                className="rounded-md border border-[#F3D08A] bg-[#FEF7E6] px-4 py-2 text-sm font-semibold text-[#8A5A0B] hover:opacity-90 disabled:opacity-50"
              >
                Mark Under Review
              </button>
            )}
            {status !== "selected" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("selected")}
                className="rounded-md bg-[#0F6E4A] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Select Team
              </button>
            )}
            {status !== "rejected" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmRejectOpen(true)}
                className="rounded-md bg-[#B42318] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Reject Team
              </button>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs font-semibold text-[#8A5A0B]">
            Final decision locked. Only a Super Admin can overturn a Selected/Rejected decision.
          </p>
        )}

        {confirmRejectOpen && (
          <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4">
            <p className="text-sm font-bold text-[#B42318]">
              Confirm Rejection
            </p>
            <p className="mt-1 text-xs text-[#17243A]">
              Marking {teamName} as Rejected locks further uploads unless a Super Admin grants an override.
            </p>
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("rejected")}
                className="rounded-md bg-[#B42318] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Confirm Reject
              </button>
              <button
                type="button"
                onClick={() => setConfirmRejectOpen(false)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#17243A]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Super Admin Controls */}
      {isSuperAdmin && (
        <section className="rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-6 space-y-6">
          <div>
            <h2 className="text-lg font-bold text-[#17243A]">
              Super Admin Actions
            </h2>
            {!recentlyReauthenticated && (
              <p className="mt-1 text-xs font-semibold text-[#8A5A0B]">
                Requires MFA re-authentication within the last 10 minutes.
              </p>
            )}
          </div>

          <form onSubmit={handleGrantOverride} className="space-y-3 rounded-lg border border-[#E2E8F0] bg-white p-4">
            <h3 className="text-sm font-bold text-[#17243A]">
              Grant Deadline Override (1–24 hours)
            </h3>
            <div className="flex flex-wrap gap-3">
              <input
                type="number"
                min={1}
                max={24}
                value={overrideHours}
                onChange={(e) => setOverrideHours(Number(e.target.value))}
                className="w-24 rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm"
              />
              <input
                type="text"
                required
                minLength={10}
                maxLength={500}
                placeholder="Audit reason (10–500 chars)..."
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="flex-1 min-w-60 rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-[#4338CA] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Grant Override
              </button>
            </div>
          </form>

          <form onSubmit={handleEraseTeam} className="space-y-3 rounded-lg border border-[#FECACA] bg-white p-4">
            <h3 className="text-sm font-bold text-[#B42318]">
              Privacy Erasure (Delete Team & Files)
            </h3>
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                required
                minLength={10}
                maxLength={500}
                placeholder="Verified erasure request reason (10–500 chars)..."
                value={eraseReason}
                onChange={(e) => setEraseReason(e.target.value)}
                className="flex-1 min-w-60 rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-[#B42318] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Erase Team Data
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
