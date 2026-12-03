import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AdminReviewClient } from "@/components/AdminReviewClient";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { formatIst } from "@/lib/time";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default async function AdminSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, ctx } = await requireAdminPage({
    currentPath: `/admin/submissions/${id}`,
  });

  const { data: sub, error: submissionError } = await supabase
    .from("submissions")
    .select(
      "id, team_id, status, confirmation_code, submitted_at, row_version, teams!inner(id, team_name, selected_ps_id, problem_statements(ps_number, title))"
    )
    .eq("id", id)
    .maybeSingle();

  if (submissionError) {
    return (
      <div>
        <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <AlertBanner variant="error">
            Unable to load this submission. Please refresh to try again.
          </AlertBanner>
        </div>
      </div>
    );
  }

  if (!sub) {
    notFound();
  }

  const teamObj = Array.isArray(sub.teams) ? sub.teams[0] : sub.teams;
  const psObj = Array.isArray(teamObj?.problem_statements)
    ? teamObj.problem_statements[0]
    : teamObj?.problem_statements;

  const [membersResult, versionsResult, reviewResult] = await Promise.all([
      supabase
        .from("team_members")
        .select("full_name, email, is_leader, affiliation")
        .eq("team_id", sub.team_id)
        .order("is_leader", { ascending: false }),
      supabase
        .from("submission_versions")
        .select(
          "id, version_number, original_filename, detected_type, size_bytes, scan_status, uploaded_at"
        )
        .eq("submission_id", sub.id)
        .order("version_number", { ascending: false }),
      supabase
        .from("reviews")
        .select("internal_note")
        .eq("submission_id", sub.id)
        .is("superseded_at", null)
        .maybeSingle(),
    ]);
  if (membersResult.error || versionsResult.error || reviewResult.error) {
    return (
      <div>
        <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <AlertBanner variant="error">
            Unable to load complete submission details. Please refresh to try again.
          </AlertBanner>
        </div>
      </div>
    );
  }
  const members = membersResult.data;
  const versions = versionsResult.data;
  const activeReview = reviewResult.data;

  const teamName = teamObj?.team_name ?? "Team";

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <Link
          href="/admin/submissions"
          className="inline-block text-xs font-semibold text-[var(--indigo)] hover:underline"
        >
          ← Back to Submissions
        </Link>

        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
              {teamName}
            </h1>
            <p className="mt-1 text-xs text-[var(--muted-soft)]">
              Confirmation:{" "}
              <span className="font-mono text-[var(--ink-navy)]">
                {sub.confirmation_code}
              </span>{" "}
              · Submitted{" "}
              <span className="font-mono">{formatIst(sub.submitted_at)}</span>
            </p>
          </div>
          <StatusBadge status={sub.status as PortalStatus} />
        </header>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
            Team Summary & Problem Statement
          </h2>
          <p className="mt-2 text-sm font-semibold text-[var(--ink-navy)]">
            {psObj ? `PS-${psObj.ps_number}: ${psObj.title}` : "No problem statement"}
          </p>
          <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Team roster members</caption>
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
                {(members ?? []).map((m, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 font-medium text-[var(--ink-navy)]">
                      {m.full_name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-soft)]">
                      {m.email}
                    </td>
                    <td className="px-4 py-2.5">
                      {m.is_leader ? "Leader" : "Member"}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--muted-soft)]">
                      {m.affiliation || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <AdminReviewClient
          key={`${sub.id}:${sub.row_version}`}
          submissionId={sub.id}
          teamId={sub.team_id}
          teamName={teamName}
          status={sub.status as PortalStatus}
          rowVersion={sub.row_version}
          confirmationCode={sub.confirmation_code}
          submittedAt={sub.submitted_at}
          isSuperAdmin={ctx.isSuperAdmin}
          recentlyReauthenticated={ctx.recentlyReauthenticated}
          currentNote={activeReview?.internal_note ?? ""}
          versions={versions ?? []}
        />
      </div>
    </div>
  );
}
