"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Plus, Trash2, UploadCloud } from "lucide-react";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { formatBytes, formatIst } from "@/lib/time";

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
}

interface DashboardClientProps {
  userEmail: string;
  emailVerified: boolean;
  registrationOpen: boolean;
  submissionOpen: boolean;
  hasOverride: boolean;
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
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadPhase, setUploadPhase] = useState<
    "idle" | "intent" | "uploading" | "confirming" | "done" | "error"
  >("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirmedCard, setConfirmedCard] = useState<SubmissionSummary | null>(
    submission
  );
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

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
    setRoster([
      ...roster,
      { full_name: "", email: "", is_leader: false, affiliation: "" },
    ]);
  }

  function removeMember(idx: number) {
    if (roster.length <= 2 || idx === 0) return;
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
      const json = (await res.json()) as { error?: string };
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
      const json = (await res.json()) as { error?: string };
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
      xhr.send(file);
    });
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    setUploadError(null);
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

      setUploadPhase("confirming");
      const confirmRes = await fetch("/api/uploads/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent_id: intentJson.intent_id,
          filename: selectedFile.name,
        }),
      });
      const confirmJson = (await confirmRes.json()) as {
        error?: string;
        submission?: {
          confirmation_code: string;
          version_number: number;
          submitted_at: string;
        };
      };
      if (!confirmRes.ok || !confirmJson.submission) {
        setUploadPhase("error");
        setUploadError(
          confirmJson.error || "File validation or confirmation failed."
        );
        return;
      }

      setConfirmedCard({
        status: "submitted",
        confirmation_code: confirmJson.submission.confirmation_code,
        version_number: confirmJson.submission.version_number,
        submitted_at: confirmJson.submission.submitted_at,
        original_filename: selectedFile.name,
      });
      setSelectedFile(null);
      setUploadPhase("done");
      router.refresh();
    } catch (err) {
      setUploadPhase("error");
      setUploadError(
        err instanceof Error ? err.message : "Upload failed. Please retry."
      );
    }
  }

  async function handleDownload(versionId: string) {
    setDownloadingId(versionId);
    try {
      const res = await fetch(
        `/api/submissions/download?versionId=${encodeURIComponent(versionId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as { url?: string; error?: string };
      if (res.ok && json.url) {
        window.open(json.url, "_blank", "noopener,noreferrer");
      } else {
        setUploadError(json.error || "Unable to download file.");
      }
    } finally {
      setDownloadingId(null);
    }
  }

  const currentPs = publishedStatements.find(
    (p) => p.id === team?.selected_ps_id
  );

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#17243A] sm:text-3xl">
            Team Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#4B5565]">
            Signed in as <span className="font-semibold text-[#17243A]">{userEmail}</span>
          </p>
        </div>
        <StatusBadge status={portalStatus} />
      </div>

      {!emailVerified && (
        <div
          role="alert"
          className="rounded-xl border border-[#F3D08A] bg-[#FEF7E6] p-5 text-sm text-[#8A5A0B]"
        >
          <p className="font-bold">Verify your email to continue</p>
          <p className="mt-1">
            You must confirm your email address before creating a team or uploading a deck.
          </p>
          <Link
            href="/verify-email"
            className="mt-3 inline-block font-semibold text-[#4338CA] underline"
          >
            Go to email verification →
          </Link>
        </div>
      )}

      {/* Section 1: Team Registration & Roster */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#17243A]">
              1. Team Registration & Roster
            </h2>
            <p className="text-xs text-[#4B5565]">
              Registration closes {formatIst(registrationClosesAt)} · 2–4 members · 1 leader · 1 girl member
            </p>
          </div>
          {team && !submission && registrationOpen && !editingRoster && (
            <button
              type="button"
              onClick={() => setEditingRoster(true)}
              className="rounded-md border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#17243A] hover:bg-[#F6F8FB]"
            >
              Edit Roster
            </button>
          )}
        </div>

        {teamError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]"
          >
            {teamError}
          </div>
        )}
        {teamSuccess && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-sm text-[#0F6E4A]"
          >
            {teamSuccess}
          </div>
        )}

        {!editingRoster && team ? (
          <div className="mt-5 space-y-3">
            <div className="rounded-lg bg-[#F6F8FB] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#4B5565]">
                Team Name
              </p>
              <p className="mt-1 text-base font-bold text-[#17243A]">
                {team.team_name}
              </p>
            </div>
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F8FB] text-xs font-semibold text-[#4B5565]">
                  <tr>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Email</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Affiliation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {initialMembers.map((m, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2.5 font-medium">{m.full_name}</td>
                      <td className="px-4 py-2.5 text-[#4B5565]">{m.email}</td>
                      <td className="px-4 py-2.5">
                        {m.is_leader ? "Team Leader" : "Member"}
                      </td>
                      <td className="px-4 py-2.5 text-[#4B5565]">
                        {m.affiliation || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {submission && (
              <p className="text-xs text-[#4B5565]">
                Roster is locked because your first submission has been confirmed.
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleTeamSubmit} className="mt-5 space-y-5">
            {!team && (
              <div>
                <label
                  htmlFor="team-name"
                  className="block text-sm font-medium text-[#17243A]"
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
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="mt-1 block w-full max-w-md rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F6F8FB]"
                />
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#17243A]">
                  Team Members (2 to 4)
                </p>
                {roster.length < 4 && (
                  <button
                    type="button"
                    onClick={addMember}
                    disabled={!emailVerified || !registrationOpen}
                    className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-3 py-1 text-xs font-semibold text-[#17243A] hover:bg-[#F6F8FB] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Member
                  </button>
                )}
              </div>

              {roster.map((member, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-[#4338CA]">
                      {idx === 0 ? "Member 1 (Team Leader)" : `Member ${idx + 1}`}
                    </span>
                    {idx > 0 && roster.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeMember(idx)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#B42318] hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-[#17243A]">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={member.full_name}
                        onChange={(e) => {
                          const next = [...roster];
                          next[idx] = { ...next[idx], full_name: e.target.value };
                          setRoster(next);
                        }}
                        className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#17243A]">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        disabled={idx === 0}
                        value={idx === 0 ? userEmail : member.email}
                        onChange={(e) => {
                          const next = [...roster];
                          next[idx] = { ...next[idx], email: e.target.value };
                          setRoster(next);
                        }}
                        className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm disabled:bg-[#E2E8F0]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#17243A]">
                        Affiliation (optional)
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={member.affiliation}
                        onChange={(e) => {
                          const next = [...roster];
                          next[idx] = { ...next[idx], affiliation: e.target.value };
                          setRoster(next);
                        }}
                        className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>

                  <label className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-[#17243A]">
                    <input
                      type="radio"
                      name="girl-member-declaration"
                      checked={girlIndex === idx}
                      onChange={() => setGirlIndex(idx)}
                      className="h-4 w-4 text-[#4338CA]"
                    />
                    <span>This member declares as a girl (private eligibility flag)</span>
                  </label>
                </div>
              ))}
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] p-3 text-xs text-[#17243A]">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1]"
              />
              <span>
                I confirm each listed member has agreed to share these details
                with the organisers, and each eligibility declaration was made by
                that member. See our{" "}
                <Link href="/privacy" className="text-[#4338CA] underline">
                  Privacy Notice
                </Link>
                .
              </span>
            </label>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={teamBusy || !emailVerified || !registrationOpen}
                className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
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
                  className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#17243A]"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}
      </section>

      {/* Section 2: Problem Statement Selection */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="text-lg font-bold text-[#17243A]">
          2. Problem Statement Selection
        </h2>

        {!team ? (
          <p className="mt-2 text-sm text-[#4B5565]">
            Register your team above before selecting a problem statement.
          </p>
        ) : team.selected_ps_id ? (
          <div className="mt-4 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] p-4">
            <p className="text-xs font-semibold uppercase text-[#4338CA]">
              Locked Problem Statement
            </p>
            <p className="mt-1 text-base font-bold text-[#17243A]">
              {currentPs
                ? `PS-${currentPs.ps_number}: ${currentPs.title} (${currentPs.domain_name})`
                : "Selected problem statement"}
            </p>
            {currentPs && (
              <Link
                href={`/problem-statements/${encodeURIComponent(currentPs.slug)}`}
                className="mt-2 inline-block text-xs font-semibold text-[#4338CA] underline"
              >
                Read problem statement brief →
              </Link>
            )}
          </div>
        ) : (
          <form onSubmit={handleSelectPs} className="mt-4 space-y-4">
            <p className="text-sm text-[#4B5565]">
              Choose one published problem statement. Selection is final once
              confirmed.
            </p>
            {psError && (
              <div
                role="alert"
                className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]"
              >
                {psError}
              </div>
            )}
            <select
              aria-label="Select a problem statement"
              value={selectedPsId}
              onChange={(e) => setSelectedPsId(e.target.value)}
              className="block w-full max-w-xl rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#17243A]"
            >
              <option value="">-- Choose a problem statement --</option>
              {publishedStatements.map((ps) => (
                <option key={ps.id} value={ps.id}>
                  [{ps.domain_name}] PS-{ps.ps_number}: {ps.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={psBusy || !selectedPsId}
              className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
            >
              {psBusy ? "Confirming..." : "Confirm Problem Statement"}
            </button>
          </form>
        )}
      </section>

      {/* Section 3: Deck Upload & Version History */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#17243A]">
              3. Presentation Deck Submission
            </h2>
            <p className="text-xs text-[#4B5565]">
              Deadline: {formatIst(submissionClosesAt)} · Allowed: .pptx or .pdf up to{" "}
              {formatBytes(maxFileBytes)}
            </p>
          </div>
          {hasOverride && (
            <span className="rounded-full bg-[#FEF7E6] px-3 py-1 text-xs font-semibold text-[#8A5A0B]">
              Organiser Override Active
            </span>
          )}
        </div>

        {confirmedCard && (
          <div className="mt-4 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-sm text-[#0F6E4A]">
            <p className="font-bold">Submission Confirmed (File Received)</p>
            <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-4">
              <div>
                <dt className="font-semibold">Confirmation Code</dt>
                <dd className="font-mono">{confirmedCard.confirmation_code}</dd>
              </div>
              <div>
                <dt className="font-semibold">Version</dt>
                <dd>v{confirmedCard.version_number}</dd>
              </div>
              <div>
                <dt className="font-semibold">Filename</dt>
                <dd className="truncate">{confirmedCard.original_filename}</dd>
              </div>
              <div>
                <dt className="font-semibold">Committed At</dt>
                <dd>{formatIst(confirmedCard.submitted_at)}</dd>
              </div>
            </dl>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]"
          >
            {uploadError}
          </div>
        )}

        <form onSubmit={handleUpload} className="mt-5 space-y-4">
          <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F6F8FB] p-5">
            <label
              htmlFor="deck-file"
              className="flex cursor-pointer flex-col items-center gap-2 text-center"
            >
              <UploadCloud className="h-7 w-7 text-[#4338CA]" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#17243A]">
                {selectedFile
                  ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                  : "Select a .pptx or .pdf file to upload"}
              </span>
              <span className="text-xs text-[#4B5565]">
                Files are structurally verified on the server before confirmation.
              </span>
              <input
                id="deck-file"
                type="file"
                accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                disabled={!canUpload || (uploadPhase !== "idle" && uploadPhase !== "done" && uploadPhase !== "error")}
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
          </div>

          {(uploadPhase === "uploading" || uploadPhase === "confirming" || uploadPhase === "intent") && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs font-medium text-[#4B5565]">
                <span>
                  {uploadPhase === "intent" && "Preparing secure upload..."}
                  {uploadPhase === "uploading" && `Uploading... ${uploadProgress}%`}
                  {uploadPhase === "confirming" && "Validating file and committing version..."}
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                <div
                  className="h-full bg-[#4338CA] transition-all"
                  style={{ width: `${uploadPhase === "confirming" ? 100 : uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={
              !canUpload ||
              !selectedFile ||
              (uploadPhase !== "idle" && uploadPhase !== "done" && uploadPhase !== "error")
            }
            className="rounded-md bg-[#4338CA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
          >
            {uploadPhase === "error" ? "Retry Upload" : submission ? "Upload Replacement Version" : "Upload Submission"}
          </button>

          {!canUpload && (
            <p className="text-xs text-[#4B5565]">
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
            <h3 className="text-sm font-bold text-[#17243A]">Version History</h3>
            <div className="mt-2 overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F8FB] text-xs font-semibold text-[#4B5565]">
                  <tr>
                    <th className="px-4 py-2">Version</th>
                    <th className="px-4 py-2">Filename</th>
                    <th className="px-4 py-2">Size</th>
                    <th className="px-4 py-2">Uploaded At</th>
                    <th className="px-4 py-2 text-right">Download</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {versions.map((v) => (
                    <tr key={v.version_id}>
                      <td className="px-4 py-2 font-mono">v{v.version_number}</td>
                      <td className="px-4 py-2">{v.original_filename}</td>
                      <td className="px-4 py-2 text-[#4B5565]">{formatBytes(v.size_bytes)}</td>
                      <td className="px-4 py-2 text-[#4B5565]">{formatIst(v.uploaded_at)}</td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleDownload(v.version_id)}
                          disabled={downloadingId === v.version_id}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs font-semibold text-[#4338CA] hover:bg-[#F6F8FB] disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          {downloadingId === v.version_id ? "Preparing..." : "Download"}
                        </button>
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
