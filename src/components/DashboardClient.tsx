"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Plus,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { downloadSubmissionVersion } from "@/lib/client/download";
import { formatBytes, formatEventTime, formatIst } from "@/lib/time";

interface MemberRow {
  full_name: string;
  email: string;
  is_leader: boolean;
  affiliation: string;
}

interface PublishedPs {
  id: string;
  ps_number: number;
  slug: string;
  title: string;
  domain_name: string;
}

interface SubmissionSummary {
  status: string;
  confirmation_code: string;
  submitted_at: string;
  version_number: number;
  original_filename: string;
}

interface VersionItem {
  version_id: string;
  version_number: number;
  original_filename: string;
  uploaded_at: string;
  size_bytes: number;
  isUnscanned: boolean;
}

interface DashboardClientProps {
  userEmail: string;
  emailVerified: boolean;
  registrationOpen: boolean;
  submissionOpen: boolean;
  hasOverride: boolean;
  eventTimezone: string;
  registrationClosesAt: string;
  submissionClosesAt: string;
  maxFileBytes: number;
  team: {
    id: string;
    team_name: string;
    selected_ps_id: string | null;
    ps_selected_at: string | null;
  } | null;
  members: MemberRow[];
  publishedStatements: PublishedPs[];
  submission: SubmissionSummary | null;
  versions: VersionItem[];
}

export function DashboardClient(props: DashboardClientProps) {
  const router = useRouter();
  const {
    userEmail,
    emailVerified,
    registrationOpen,
    submissionOpen,
    hasOverride,
    eventTimezone,
    registrationClosesAt,
    submissionClosesAt,
    maxFileBytes,
    team,
    members: initialMembers,
    publishedStatements,
    submission,
    versions,
  } = props;

  // Team Registration / Roster Edit State
  const [editingRoster, setEditingRoster] = useState(!team);
  const [teamName, setTeamName] = useState(team?.team_name ?? "");
  const [roster, setRoster] = useState<MemberRow[]>(
    initialMembers.length >= 2
      ? initialMembers
      : [
          { full_name: "", email: userEmail, is_leader: true, affiliation: "" },
          { full_name: "", email: "", is_leader: false, affiliation: "" },
        ]
  );
  const [girlIndex, setGirlIndex] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [teamSuccess, setTeamSuccess] = useState<string | null>(null);

  // Problem Statement Selection State
  const [selectedPsId, setSelectedPsId] = useState(team?.selected_ps_id ?? "");
  const [psBusy, setPsBusy] = useState(false);
  const [psError, setPsError] = useState<string | null>(null);

  // Upload State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    intentId: string;
    filename: string;
  } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadPhase, setUploadPhase] = useState<
    "idle" | "intent" | "uploading" | "confirming" | "done" | "error"
  >("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [optimisticCard, setOptimisticCard] = useState<SubmissionSummary | null>(null);
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(() => new Set());

  const confirmedCard =
    optimisticCard && optimisticCard.version_number > (submission?.version_number ?? 0)
      ? optimisticCard
      : submission ?? optimisticCard;

  const portalStatus: PortalStatus = (confirmedCard?.status ??
    submission?.status ??
    "not_submitted") as PortalStatus;
  const isFinalDecision =
    portalStatus === "selected" || portalStatus === "rejected";
  const canUpload =
    Boolean(team) &&
    Boolean(team?.selected_ps_id) &&
    (submissionOpen || hasOverride) &&
    (!isFinalDecision || hasOverride);

  function addMember() {
    if (roster.length >= 4) return;
    setConsentChecked(false);
    setRoster([
      ...roster,
      { full_name: "", email: "", is_leader: false, affiliation: "" },
    ]);
  }

  function removeMember(idx: number) {
    if (roster.length <= 2 || idx === 0) return;
    setConsentChecked(false);
    const next = roster.filter((_, i) => i !== idx);
    setRoster(next);
    if (girlIndex === idx) setGirlIndex(null);
    else if (girlIndex !== null && girlIndex > idx) setGirlIndex(girlIndex - 1);
  }

  async function handleTeamSubmit(e: FormEvent) {
    e.preventDefault();
    setTeamError(null);
    setTeamSuccess(null);

    if (girlIndex === null || girlIndex < 0 || girlIndex >= roster.length) {
      setTeamError("Select exactly one team member who declares as a girl.");
      return;
    }
    if (!consentChecked) {
      setTeamError("You must confirm member consent and eligibility accuracy.");
      return;
    }

    const payloadMembers = roster.map((m, idx) => ({
      full_name: m.full_name.trim(),
      email: idx === 0 ? userEmail : m.email.trim(),
      is_leader: idx === 0,
      declares_girl: idx === girlIndex,
      affiliation: m.affiliation.trim(),
    }));

    setTeamBusy(true);
    try {
      const endpoint = team ? "/api/teams/update" : "/api/teams/create";
      const body = team
        ? {
            team_id: team.id,
            members: payloadMembers,
            consent_confirmed: true,
          }
        : {
            team_name: teamName.trim(),
            members: payloadMembers,
            consent_confirmed: true,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setTeamError(json.error || "Unable to save team details.");
        return;
      }

      setTeamSuccess(team ? "Team roster updated." : "Team registered successfully.");
      setEditingRoster(false);
      router.refresh();
    } catch {
      setTeamError("Network error while saving team.");
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleSelectPs(e: FormEvent) {
    e.preventDefault();
    setPsError(null);
    if (!selectedPsId) {
      setPsError("Choose a problem statement first.");
      return;
    }

    setPsBusy(true);
    try {
      const res = await fetch("/api/teams/select-ps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ps_id: selectedPsId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPsError(json.error || "Unable to lock problem statement.");
        return;
      }
      router.refresh();
    } catch {
      setPsError("Network error while selecting problem statement.");
    } finally {
      setPsBusy(false);
    }
  }

  function putFileWithProgress(
    signedUrl: string,
    file: File,
    contentType: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", signedUrl);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable) {
          setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Storage upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error during file upload"));
      xhr.ontimeout = () => reject(new Error("Upload timed out. Please retry."));
      xhr.timeout = 120_000;
      xhr.send(file);
    });
  }

  async function confirmUploadedFile(intentId: string, filename: string) {
    setUploadPhase("confirming");
    const confirmRes = await fetch("/api/uploads/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intent_id: intentId, filename }),
    });
    const confirmJson = (await confirmRes.json().catch(() => null)) as
      | {
          error?: string;
          submission?: {
            confirmation_code: string;
            version_number: number;
            submitted_at: string;
          };
        }
      | null;
    if (!confirmRes.ok || !confirmJson?.submission) {
      if ([400, 403, 404].includes(confirmRes.status)) {
        setPendingConfirmation(null);
      }
      setUploadPhase("error");
      setUploadError(confirmJson?.error || "File validation or confirmation failed.");
      return;
    }

    setOptimisticCard({
      status: "submitted",
      confirmation_code: confirmJson.submission.confirmation_code,
      version_number: confirmJson.submission.version_number,
      submitted_at: confirmJson.submission.submitted_at,
      original_filename: filename,
    });
    setPendingConfirmation(null);
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploadPhase("done");
    router.refresh();
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    setUploadError(null);
    if (pendingConfirmation) {
      try {
        await confirmUploadedFile(
          pendingConfirmation.intentId,
          pendingConfirmation.filename
        );
      } catch (err) {
        setUploadPhase("error");
        setUploadError(
          err instanceof Error ? err.message : "Confirmation failed. Please retry."
        );
      }
      return;
    }
    if (!selectedFile) {
      setUploadError("Choose a .pptx or .pdf file first.");
      return;
    }

    const lower = selectedFile.name.toLowerCase();
    const ext = lower.endsWith(".pdf")
      ? "pdf"
      : lower.endsWith(".pptx")
        ? "pptx"
        : null;

    if (!ext) {
      setUploadError("Only .pptx and .pdf files are accepted.");
      return;
    }
    if (selectedFile.size <= 0 || selectedFile.size > maxFileBytes) {
      setUploadError(`File must be between 1 byte and ${formatBytes(maxFileBytes)}.`);
      return;
    }

    const mime =
      ext === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.presentationml.presentation";

    try {
      setUploadPhase("intent");
      setUploadProgress(0);

      const intentRes = await fetch("/api/uploads/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ size_bytes: selectedFile.size, ext }),
      });
      const intentJson = (await intentRes.json()) as {
        error?: string;
        intent_id?: string;
        signed_url?: string;
      };
      if (!intentRes.ok || !intentJson.intent_id || !intentJson.signed_url) {
        setUploadPhase("error");
        setUploadError(intentJson.error || "Could not start upload.");
        return;
      }

      setUploadPhase("uploading");
      await putFileWithProgress(intentJson.signed_url, selectedFile, mime);
      const uploadToConfirm = {
        intentId: intentJson.intent_id,
        filename: selectedFile.name,
      };
      setPendingConfirmation(uploadToConfirm);
      await confirmUploadedFile(uploadToConfirm.intentId, uploadToConfirm.filename);
    } catch (err) {
      setUploadPhase("error");
      setUploadError(
        err instanceof Error ? err.message : "Upload failed. Please retry."
      );
    }
  }

  async function handleDownload(versionId: string) {
    setDownloadingIds((current) => new Set(current).add(versionId));
    try {
      const result = await downloadSubmissionVersion(versionId);
      if (!result.ok) {
        setUploadError(result.error);
      }
    } finally {
      setDownloadingIds((current) => {
        const next = new Set(current);
        next.delete(versionId);
        return next;
      });
    }
  }

  const currentPs = publishedStatements.find(
    (p) => p.id === team?.selected_ps_id
  );
  const uploadBusy =
    uploadPhase === "intent" ||
    uploadPhase === "uploading" ||
    uploadPhase === "confirming";
  const progressValue = uploadPhase === "confirming" ? 100 : uploadProgress;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)] sm:text-3xl">
            Team Dashboard
          </h1>
          <p className="mt-1 truncate text-sm text-[var(--muted-soft)]">
            Signed in as{" "}
            <span className="font-mono font-semibold text-[var(--ink-navy)]">
              {userEmail}
            </span>
          </p>
        </div>
        <StatusBadge status={portalStatus} />
      </div>

      {!emailVerified && (
        <AlertBanner variant="warning" title="Verify your email to continue">
          <p>
            You must confirm your email address before registering a team or uploading
            a deck.
          </p>
          <Link
            href="/verify-email"
            className="mt-2 inline-block font-semibold text-[var(--indigo)] underline"
          >
            Go to email verification →
          </Link>
        </AlertBanner>
      )}

      {/* Section 1: Team Registration & Roster */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
              1. Team Registration & Roster
            </h2>
            <p id="team-rules-hint" className="mt-1 text-xs text-[var(--muted-soft)]">
              Closes{" "}
              <span className="font-mono text-[var(--ink-navy)]">
                {formatEventTime(registrationClosesAt, eventTimezone)}
              </span>{" "}
              ({eventTimezone}) · 2–4 members · 1 leader · 1 girl member
            </p>
          </div>
          {team && !confirmedCard && registrationOpen && !editingRoster && (
            <button
              type="button"
              onClick={() => {
                setRoster(
                  initialMembers.length >= 2
                    ? initialMembers
                    : [
                        { full_name: "", email: userEmail, is_leader: true, affiliation: "" },
                        { full_name: "", email: "", is_leader: false, affiliation: "" },
                      ]
                );
                setGirlIndex(null);
                setConsentChecked(false);
                setEditingRoster(true);
              }}
              aria-label={`Edit team roster for ${team.team_name}`}
              className="rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
            >
              Edit Roster
            </button>
          )}
        </div>

        {teamError && (
          <AlertBanner id="team-error" variant="error" className="mt-4">
            {teamError}
          </AlertBanner>
        )}
        {teamSuccess && (
          <AlertBanner id="team-success" variant="success" className="mt-4">
            {teamSuccess}
          </AlertBanner>
        )}

        {(!editingRoster || confirmedCard) && team ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-soft)]">
                Team Name
              </p>
              <p className="font-display mt-1 text-base font-bold text-[var(--ink-navy)]">
                {team.team_name}
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Registered team members</caption>
                <thead className="bg-[var(--bg-soft)] text-xs font-semibold text-[var(--muted-soft)]">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      Name
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Email
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Role
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Affiliation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {initialMembers.map((m, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2.5 font-medium text-[var(--ink-navy)]">
                        {m.full_name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-soft)]">
                        {m.email}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--ink-navy)]">
                        {m.is_leader ? "Team Leader" : "Member"}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--muted-soft)]">
                        {m.affiliation || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {confirmedCard && (
              <p className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-soft)]">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Roster is locked because your first submission has been confirmed.
                </span>
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleTeamSubmit} className="mt-5 space-y-5">
            <fieldset disabled={teamBusy} className="space-y-5">
            {!team && (
              <div>
                <label
                  htmlFor="team-name"
                  className="block text-sm font-medium text-[var(--ink-navy)]"
                >
                  Team Name
                </label>
                <input
                  id="team-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  disabled={!emailVerified || !registrationOpen}
                  aria-describedby={
                    teamError ? "team-rules-hint team-error" : "team-rules-hint"
                  }
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="mt-1 block w-full max-w-md rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)] disabled:bg-[var(--bg-soft)]"
                />
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--ink-navy)]">
                  Team Members (2 to 4)
                </p>
                {roster.length < 4 && (
                  <button
                    type="button"
                    onClick={addMember}
                    disabled={!emailVerified || !registrationOpen}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Member</span>
                  </button>
                )}
              </div>

              {roster.map((member, idx) => {
                const nameId = `member-${idx}-name`;
                const emailId = `member-${idx}-email`;
                const affiliationId = `member-${idx}-affiliation`;
                const girlId = `member-${idx}-girl`;
                const removeTarget = member.full_name.trim()
                  ? `member ${idx + 1}: ${member.full_name.trim()}`
                  : `member ${idx + 1}`;

                return (
                  <fieldset
                    key={idx}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-4"
                  >
                    <legend className="text-xs font-bold uppercase tracking-wide text-[var(--indigo)]">
                      {idx === 0 ? "Member 1 (Team Leader)" : `Member ${idx + 1}`}
                    </legend>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {idx > 0 && roster.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeMember(idx)}
                          aria-label={`Remove ${removeTarget}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--danger)] hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor={nameId}
                          className="block text-xs font-medium text-[var(--ink-navy)]"
                        >
                          Full Name
                        </label>
                        <input
                          id={nameId}
                          type="text"
                          required
                          minLength={2}
                          maxLength={100}
                          aria-describedby={teamError ? "team-error" : undefined}
                          value={member.full_name}
                          onChange={(e) => {
                            setConsentChecked(false);
                            const next = [...roster];
                            next[idx] = { ...next[idx], full_name: e.target.value };
                            setRoster(next);
                          }}
                          className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-sm text-[var(--ink-navy)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={emailId}
                          className="block text-xs font-medium text-[var(--ink-navy)]"
                        >
                          Email
                        </label>
                        <input
                          id={emailId}
                          type="email"
                          required
                          disabled={idx === 0}
                          aria-describedby={teamError ? "team-error" : undefined}
                          value={idx === 0 ? userEmail : member.email}
                          onChange={(e) => {
                            setConsentChecked(false);
                            const next = [...roster];
                            next[idx] = { ...next[idx], email: e.target.value };
                            setRoster(next);
                          }}
                          className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-sm text-[var(--ink-navy)] disabled:bg-[var(--border-subtle)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={affiliationId}
                          className="block text-xs font-medium text-[var(--ink-navy)]"
                        >
                          Affiliation (optional)
                        </label>
                        <input
                          id={affiliationId}
                          type="text"
                          maxLength={100}
                          value={member.affiliation}
                          onChange={(e) => {
                            setConsentChecked(false);
                            const next = [...roster];
                            next[idx] = {
                              ...next[idx],
                              affiliation: e.target.value,
                            };
                            setRoster(next);
                          }}
                          className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-1.5 text-sm text-[var(--ink-navy)]"
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <input
                        id={girlId}
                        type="radio"
                        name="girl-member-declaration"
                        checked={girlIndex === idx}
                        onChange={() => {
                          setConsentChecked(false);
                          setGirlIndex(idx);
                        }}
                        className="h-4 w-4 accent-[var(--indigo)]"
                      />
                      <label
                        htmlFor={girlId}
                        className="text-xs font-medium text-[var(--ink-navy)]"
                      >
                        This member declares as a girl (private eligibility flag)
                      </label>
                    </div>
                  </fieldset>
                );
              })}
            </div>

            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-3 text-xs text-[var(--ink-navy)]">
              <input
                id="consent-confirmed"
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--indigo)]"
              />
              <label htmlFor="consent-confirmed" className="leading-relaxed">
                I confirm each listed member has agreed to share these details with
                the organisers, and each eligibility declaration was made by that
                member. See our{" "}
                <Link href="/privacy" className="text-[var(--indigo)] underline">
                  Privacy Notice
                </Link>
                .
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={teamBusy || !emailVerified || !registrationOpen}
                className="rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                {teamBusy
                  ? "Saving..."
                  : team
                    ? "Save Roster Changes"
                    : "Register Team"}
              </button>
              {team && (
                <button
                  type="button"
                  onClick={() => setEditingRoster(false)}
                  disabled={teamBusy}
                  className="rounded-md border border-[var(--border-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
                >
                  Cancel
                </button>
              )}
            </div>
            </fieldset>
          </form>
        )}
      </section>

      {/* Section 2: Problem Statement Selection */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
          2. Problem Statement Selection
        </h2>

        {!team ? (
          <p className="mt-2 text-sm text-[var(--muted-soft)]">
            Register your team above before selecting a problem statement.
          </p>
        ) : team.selected_ps_id ? (
          <div className="mt-4 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] p-4">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--indigo)]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Locked Problem Statement</span>
            </p>
            <p className="font-display mt-1 text-base font-bold text-[var(--ink-navy)]">
              {currentPs
                ? `PS-${currentPs.ps_number}: ${currentPs.title} (${currentPs.domain_name})`
                : "Selected problem statement"}
            </p>
            {currentPs && (
              <Link
                href={`/problem-statements/${encodeURIComponent(currentPs.slug)}`}
                className="mt-2 inline-block text-xs font-semibold text-[var(--indigo)] underline"
              >
                Read problem statement brief →
              </Link>
            )}
          </div>
        ) : (
          <form onSubmit={handleSelectPs} className="mt-4 space-y-4">
            <p id="ps-selection-hint" className="text-sm text-[var(--muted-soft)]">
              Choose one published problem statement. Selection is final once confirmed.
            </p>
            {psError && (
              <AlertBanner id="ps-error" variant="error">
                {psError}
              </AlertBanner>
            )}
            <div>
              <label
                htmlFor="ps-select"
                className="block text-sm font-medium text-[var(--ink-navy)]"
              >
                Problem Statement
              </label>
              <select
                id="ps-select"
                value={selectedPsId}
                disabled={psBusy}
                onChange={(e) => setSelectedPsId(e.target.value)}
                aria-describedby={
                  psError ? "ps-selection-hint ps-error" : "ps-selection-hint"
                }
                className="mt-1 block w-full max-w-xl rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
              >
                <option value="">-- Choose a problem statement --</option>
                {publishedStatements.map((ps) => (
                  <option key={ps.id} value={ps.id}>
                    [{ps.domain_name}] PS-{ps.ps_number}: {ps.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={psBusy || !selectedPsId}
              className="rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {psBusy ? "Confirming..." : "Confirm Problem Statement"}
            </button>
          </form>
        )}
      </section>

      {/* Section 3: Deck Upload & Version History */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
              3. Presentation Deck Submission
            </h2>
            <p id="deck-file-rules" className="mt-1 text-xs text-[var(--muted-soft)]">
              Deadline:{" "}
              <span className="font-mono text-[var(--ink-navy)]">
                {formatEventTime(submissionClosesAt, eventTimezone)}
              </span>{" "}
              ({eventTimezone}) · Allowed:{" "}
              <span className="font-mono">.pptx</span> or{" "}
              <span className="font-mono">.pdf</span> up to{" "}
              <span className="font-mono">{formatBytes(maxFileBytes)}</span>
            </p>
          </div>
          {hasOverride && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F3D08A] bg-[#FEF7E6] px-3 py-1 text-xs font-semibold text-[var(--warning)]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Organiser Override Active</span>
            </span>
          )}
        </div>

        {confirmedCard && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-sm text-[var(--success)]"
          >
            <p className="inline-flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Submission Confirmed (File Received)</span>
            </p>
            <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="min-w-0">
                <dt className="font-semibold">Confirmation Code</dt>
                <dd className="mt-0.5 font-mono break-all">
                  {confirmedCard.confirmation_code}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-semibold">Version</dt>
                <dd className="mt-0.5 font-mono">v{confirmedCard.version_number}</dd>
              </div>
              <div className="min-w-0">
                <dt className="font-semibold">Filename</dt>
                <dd className="mt-0.5 truncate" title={confirmedCard.original_filename}>
                  {confirmedCard.original_filename}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-semibold">Committed At (IST)</dt>
                <dd className="mt-0.5 font-mono">
                  {formatIst(confirmedCard.submitted_at)}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {uploadError && (
          <AlertBanner id="upload-error" variant="error" className="mt-4">
            {uploadError}
          </AlertBanner>
        )}

        <form onSubmit={handleUpload} className="mt-5 space-y-4">
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--indigo)]">
            <label
              htmlFor="deck-file"
              className="flex cursor-pointer flex-col items-center gap-2 text-center"
            >
              <UploadCloud
                className="h-7 w-7 text-[var(--indigo)]"
                aria-hidden="true"
              />
              <span className="max-w-full break-all text-sm font-semibold text-[var(--ink-navy)]">
                {selectedFile
                  ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                  : "Select a .pptx or .pdf file to upload"}
              </span>
              <span className="text-xs text-[var(--muted-soft)]">
                Files are structurally verified on the server before confirmation.
              </span>
              <input
                id="deck-file"
                type="file"
                accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                disabled={!canUpload || uploadBusy || Boolean(pendingConfirmation)}
                aria-describedby={
                  uploadError ? "deck-file-rules upload-error" : "deck-file-rules"
                }
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                ref={fileInputRef}
                className="sr-only"
              />
            </label>
          </div>

          {uploadBusy && (
            <div className="space-y-1.5">
              <div className="flex justify-between gap-2 text-xs font-medium text-[var(--muted-soft)]">
                <span aria-live="polite">
                  {uploadPhase === "intent" && "Preparing secure upload..."}
                  {uploadPhase === "uploading" && `Uploading... ${uploadProgress}%`}
                  {uploadPhase === "confirming" &&
                    "Validating file and committing version..."}
                </span>
                <span className="font-mono">{progressValue}%</span>
              </div>
              <progress
                className="portal-progress"
                value={progressValue}
                max={100}
                aria-label="Deck upload progress"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={
              !canUpload || (!selectedFile && !pendingConfirmation) || uploadBusy
            }
            className="rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {pendingConfirmation
              ? "Retry Confirmation"
              : uploadPhase === "error"
                ? "Retry Upload"
              : submission
                ? "Upload Replacement Version"
                : "Upload Submission"}
          </button>

          {!canUpload && (
            <p className="text-xs text-[var(--muted-soft)]">
              {!team
                ? "Register your team first."
                : !team.selected_ps_id
                  ? "Select and confirm a problem statement before uploading."
                  : isFinalDecision && !hasOverride
                    ? "Uploads are locked after a final review decision."
                    : "Submission window is currently closed."}
            </p>
          )}
        </form>

        {versions.length > 0 && (
          <div className="mt-6">
            <h3 className="font-display text-sm font-bold text-[var(--ink-navy)]">
              Version History
            </h3>
            <div className="mt-2 overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Uploaded deck versions</caption>
                <thead className="bg-[var(--bg-soft)] text-xs font-semibold text-[var(--muted-soft)]">
                  <tr>
                    <th scope="col" className="px-4 py-2">
                      Version
                    </th>
                    <th scope="col" className="px-4 py-2">
                      Filename
                    </th>
                    <th scope="col" className="px-4 py-2">
                      Size
                    </th>
                    <th scope="col" className="px-4 py-2">
                      Uploaded At
                    </th>
                    <th scope="col" className="px-4 py-2 text-right">
                      Download
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {versions.map((v) => (
                    <tr key={v.version_id}>
                      <td className="px-4 py-2 font-mono">v{v.version_number}</td>
                      <td className="max-w-xs break-words px-4 py-2">
                        {v.original_filename}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-[var(--muted-soft)]">
                        {formatBytes(v.size_bytes)}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-[var(--muted-soft)]">
                        {formatIst(v.uploaded_at)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {v.isUnscanned ? (
                          <span className="text-xs font-medium text-[var(--muted-soft)]">
                            Uploaded and validated
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownload(v.version_id)}
                            disabled={downloadingIds.has(v.version_id)}
                            aria-label={`Download version ${v.version_number}: ${v.original_filename}`}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--indigo)] hover:bg-[var(--bg-soft)] disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {downloadingIds.has(v.version_id)
                                ? "Preparing..."
                                : "Download"}
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
