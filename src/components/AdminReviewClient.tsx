"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download, Eye } from "lucide-react";
import type { PortalStatus } from "@/components/StatusBadge";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { AdminSubmissionPreview } from "@/components/AdminSubmissionPreview";
import { downloadSubmissionVersion } from "@/lib/client/download";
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

const UNSCANNED_DOWNLOAD_WARNING =
  "Unscanned. Open only in a sandbox or on a managed device. Do not open on a personal device.";

export function AdminReviewClient(props: AdminReviewClientProps) {
  const router = useRouter();
  const {
    submissionId,
    teamId,
    teamName,
    status,
    rowVersion,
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
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(() => new Set());
  const [previewVersion, setPreviewVersion] = useState<VersionItem | null>(null);
  const [unscannedDownload, setUnscannedDownload] = useState<VersionItem | null>(null);

  // Super Admin override state
  const [overrideHours, setOverrideHours] = useState(24);
  const [overrideReason, setOverrideReason] = useState("");
  const [eraseReason, setEraseReason] = useState("");

  const rejectTriggerRef = useRef<HTMLButtonElement>(null);
  const rejectDialogRef = useRef<HTMLDivElement>(null);
  const wasDialogOpenRef = useRef(false);

  const isFinal = status === "selected" || status === "rejected";
  const canReview = !isFinal || isSuperAdmin;

  useEffect(() => {
    if (confirmRejectOpen) {
      wasDialogOpenRef.current = true;
      rejectDialogRef.current?.focus();
    } else if (wasDialogOpenRef.current) {
      wasDialogOpenRef.current = false;
      rejectTriggerRef.current?.focus();
    }
  }, [confirmRejectOpen]);

  useEffect(() => {
    if (!confirmRejectOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setConfirmRejectOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmRejectOpen]);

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
      const json = (await res.json().catch(() => ({}))) as { error?: string };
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
    setDownloadingIds((current) => new Set(current).add(versionId));
    setError(null);
    try {
      const result = await downloadSubmissionVersion(versionId);
      if (!result.ok) {
        setError(result.error);
      }
    } finally {
      setDownloadingIds((current) => {
        const next = new Set(current);
        next.delete(versionId);
        return next;
      });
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
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to grant override.");
        return;
      }
      setOverrideReason("");
      setSuccess(`Granted ${overrideHours}h override for ${teamName}.`);
      router.refresh();
    } catch {
      setError("Network error while granting override.");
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
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to erase team.");
        return;
      }
      router.push("/admin/submissions");
      router.refresh();
    } catch {
      setError("Network error while erasing team data.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <AlertBanner id="admin-review-error" variant="error">
          {error}
        </AlertBanner>
      )}
      {success && (
        <AlertBanner id="admin-review-success" variant="success">
          {success}
        </AlertBanner>
      )}
      {versions.some((version) => version.scan_status === "skipped") && (
        <AlertBanner
          id="admin-unscanned-warning"
          variant="warning"
          title="Unscanned upload"
        >
          {UNSCANNED_DOWNLOAD_WARNING}
        </AlertBanner>
      )}

      {/* Versions & Secure Download */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
          Submitted File Versions
        </h2>
        {versions.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-6 text-center">
            <p className="text-sm font-semibold text-[var(--ink-navy)]">
              No uploaded file versions yet.
            </p>
            <p className="mt-1 text-xs text-[var(--muted-soft)]">
              Versions will appear here once the team completes a verified .pptx or .pdf
              submission.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Submitted file versions and security scan status
                </caption>
                <thead className="bg-[var(--bg-soft)] text-xs font-semibold text-[var(--muted-soft)]">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      Version
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Filename
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Size
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      AV Scan
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Uploaded
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      File
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {versions.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-2.5 font-mono">v{v.version_number}</td>
                      <td className="max-w-xs break-all px-4 py-2.5 text-[var(--ink-navy)]">
                        {v.original_filename}
                        {v.scan_status !== "clean" && (
                          <span className="mt-1 block text-xs text-[var(--muted-soft)]">
                            Preview requires a clean security scan.
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-soft)]">
                        {formatBytes(v.size_bytes)}
                      </td>
                      <td className="px-4 py-2.5">
                        {v.scan_status === "skipped" || v.scan_status === "pending" ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[#F3D08A] bg-[#FEF7E6] px-2 py-0.5 text-xs font-semibold text-[var(--warning)]">
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Unscanned ({v.scan_status})</span>
                          </span>
                        ) : (
                          <span
                            className={`text-xs font-semibold ${
                              v.scan_status === "clean"
                                ? "text-[var(--success)]"
                                : "text-[var(--danger)]"
                            }`}
                          >
                            {v.scan_status}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-soft)]">
                        {formatIst(v.uploaded_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          {(v.detected_type === "pptx" ||
                            v.detected_type === "pdf") && (
                            <button
                              type="button"
                              disabled={v.scan_status !== "clean"}
                              onClick={() =>
                                setPreviewVersion((current) =>
                                  current?.id === v.id ? null : v
                                )
                              }
                              aria-expanded={previewVersion?.id === v.id}
                              aria-controls={
                                previewVersion?.id === v.id
                                  ? "admin-submission-preview"
                                  : undefined
                              }
                              aria-label={`${
                                v.scan_status === "clean" &&
                                previewVersion?.id === v.id
                                  ? "Close"
                                  : "Preview"
                              } version ${v.version_number}: ${v.original_filename}`}
                              title={
                                v.scan_status === "clean"
                                  ? "Preview this file"
                                  : "Preview requires a clean security scan"
                              }
                              className="inline-flex items-center gap-1 rounded border border-[var(--indigo)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--indigo)] hover:bg-[var(--bg-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {v.scan_status === "clean" &&
                                previewVersion?.id === v.id
                                  ? "Close preview"
                                  : "Preview"}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (v.scan_status === "skipped") {
                                setUnscannedDownload(v);
                              } else {
                                void handleDownload(v.id);
                              }
                            }}
                            disabled={downloadingIds.has(v.id)}
                            aria-label={`${
                              v.scan_status === "skipped"
                                ? "Download unscanned"
                                : "Download"
                            } version ${v.version_number}: ${v.original_filename}${
                              v.scan_status === "skipped"
                                ? " (confirmation required)"
                                : ""
                            }`}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--indigo)] hover:bg-[var(--bg-soft)] disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {downloadingIds.has(v.id) ? "Preparing..." : "Download"}
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {unscannedDownload && (
              <AlertBanner
                id="admin-unscanned-download-confirmation"
                variant="warning"
                title={`Confirm download of version ${unscannedDownload.version_number}`}
                className="mt-3"
              >
                <p>{UNSCANNED_DOWNLOAD_WARNING}</p>
                <p className="mt-1 break-all font-semibold">
                  {unscannedDownload.original_filename}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const versionId = unscannedDownload.id;
                      setUnscannedDownload(null);
                      void handleDownload(versionId);
                    }}
                    className="rounded border border-[var(--warning)] bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    I understand, download
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnscannedDownload(null)}
                    className="rounded border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </AlertBanner>
            )}
            <p className="mt-2 text-xs text-[var(--warning)]">
              Files can be previewed only after a clean security scan. Unscanned or flagged
              files cannot be opened in the preview viewer.
            </p>
            {previewVersion && (
              <AdminSubmissionPreview
                key={previewVersion.id}
                id="admin-submission-preview"
                versionId={previewVersion.id}
                filename={previewVersion.original_filename}
                versionNumber={previewVersion.version_number}
                fileType={
                  previewVersion.detected_type === "pdf" ? "pdf" : "pptx"
                }
                onClose={() => setPreviewVersion(null)}
              />
            )}
          </>
        )}
      </section>

      {/* Review Decision Controls */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
          Review Decision
        </h2>
        <p className="mt-1 text-xs text-[var(--muted-soft)]">
          Internal notes are visible to admins only and are never included in exports or
          audit logs.
        </p>

        <div className="mt-4">
          <label
            htmlFor="internal-note"
            className="block text-sm font-medium text-[var(--ink-navy)]"
          >
            Internal Reviewer Note (optional)
          </label>
          <textarea
            id="internal-note"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={!canReview || busy}
            className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)] disabled:bg-[var(--bg-soft)]"
          />
        </div>

        {canReview ? (
          <div className="mt-4 flex flex-wrap gap-3">
            {status !== "under_review" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("under_review")}
                className="rounded-md border border-[#F3D08A] bg-[#FEF7E6] px-4 py-2 text-sm font-semibold text-[var(--warning)] hover:opacity-90 disabled:opacity-50"
              >
                Mark Under Review
              </button>
            )}
            {status !== "selected" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("selected")}
                className="rounded-md bg-[var(--success)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Select Team
              </button>
            )}
            {status !== "rejected" && (
              <button
                ref={rejectTriggerRef}
                type="button"
                disabled={busy}
                aria-expanded={confirmRejectOpen}
                onClick={() => setConfirmRejectOpen(true)}
                className="rounded-md bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Reject Team
              </button>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs font-semibold text-[var(--warning)]">
            Final decision locked. Only a Super Admin can overturn a Selected/Rejected
            decision.
          </p>
        )}

        {confirmRejectOpen && (
          <div
            ref={rejectDialogRef}
            role="alertdialog"
            aria-modal="false"
            aria-labelledby="reject-dialog-title"
            aria-describedby="reject-dialog-desc"
            tabIndex={-1}
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--danger)]"
          >
            <p id="reject-dialog-title" className="text-sm font-bold text-[var(--danger)]">
              Confirm Rejection
            </p>
            <p id="reject-dialog-desc" className="mt-1 text-xs text-[var(--ink-navy)]">
              Marking {teamName} as Rejected locks further uploads unless a Super Admin
              grants an override.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("rejected")}
                className="rounded-md bg-[var(--danger)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Confirm Reject
              </button>
              <button
                type="button"
                onClick={() => setConfirmRejectOpen(false)}
                className="rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Super Admin Controls */}
      {isSuperAdmin && (
        <section className="space-y-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-5 sm:p-6">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
              Super Admin Actions
            </h2>
            {!recentlyReauthenticated && (
              <AlertBanner variant="warning" className="mt-3">
                <span>
                  Deadline overrides and privacy erasure require MFA re-authentication
                  within the last 10 minutes.{" "}
                </span>
                <Link
                  href={`/admin/mfa?next=${encodeURIComponent(`/admin/submissions/${submissionId}`)}`}
                  className="font-semibold text-[var(--indigo)] underline"
                >
                  Re-authenticate now →
                </Link>
              </AlertBanner>
            )}
          </div>

          <form
            onSubmit={handleGrantOverride}
            className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-white p-4"
          >
            <h3 className="font-display text-sm font-bold text-[var(--ink-navy)]">
              Grant Deadline Override (1–24 hours)
            </h3>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="w-full sm:w-28">
                <label
                  htmlFor="override-hours"
                  className="block text-xs font-semibold text-[var(--ink-navy)]"
                >
                  Hours
                </label>
                <input
                  id="override-hours"
                  type="number"
                  min={1}
                  max={24}
                  value={overrideHours}
                  onChange={(e) => setOverrideHours(Number(e.target.value))}
                  className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-sm text-[var(--ink-navy)]"
                />
              </div>
              <div className="min-w-0 w-full sm:flex-1">
                <label
                  htmlFor="override-reason"
                  className="block text-xs font-semibold text-[var(--ink-navy)]"
                >
                  Audit Reason (10–500 characters)
                </label>
                <input
                  id="override-reason"
                  type="text"
                  required
                  minLength={10}
                  maxLength={500}
                  placeholder="Document organiser approval reason..."
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-sm text-[var(--ink-navy)]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-[var(--indigo)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:w-auto"
              >
                Grant Override
              </button>
            </div>
          </form>

          <form
            onSubmit={handleEraseTeam}
            className="space-y-3 rounded-lg border border-[#FECACA] bg-white p-4"
          >
            <h3 className="font-display text-sm font-bold text-[var(--danger)]">
              Privacy Erasure (Delete Team & Files)
            </h3>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 w-full sm:flex-1">
                <label
                  htmlFor="erase-reason"
                  className="block text-xs font-semibold text-[var(--ink-navy)]"
                >
                  Verified Erasure Request Reason (10–500 characters)
                </label>
                <input
                  id="erase-reason"
                  type="text"
                  required
                  minLength={10}
                  maxLength={500}
                  placeholder="Reference verified erasure ticket or leader request..."
                  value={eraseReason}
                  onChange={(e) => setEraseReason(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-sm text-[var(--ink-navy)]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-[var(--danger)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:w-auto"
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
