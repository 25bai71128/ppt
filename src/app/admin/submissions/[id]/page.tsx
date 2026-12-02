import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AdminReviewClient } from "@/components/AdminReviewClient";
import type { PortalStatus } from "@/components/StatusBadge";

export default async function AdminSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, ctx } = await requireAdminPage({
    currentPath: `/admin/submissions/${id}`,
  });

  const { data: sub } = await supabase
    .from("submissions")
    .select(
      "id, team_id, status, confirmation_code, submitted_at, row_version, teams!inner(id, team_name, selected_ps_id, problem_statements(ps_number, title))"
    )
    .eq("id", id)
    .maybeSingle();

  if (!sub) {
    notFound();
  }

  const teamObj = Array.isArray(sub.teams) ? sub.teams[0] : sub.teams;
  const psObj = Array.isArray(teamObj?.problem_statements)
    ? teamObj.problem_statements[0]
    : teamObj?.problem_statements;

  const [{ data: members }, { data: versions }, { data: activeReview }] =
    await Promise.all([
      supabase
        .from("team_members")
        .select("full_name, email, is_leader, affiliation")
        .eq("team_id", sub.team_id)
        .order("is_leader", { ascending: false }),
      supabase
        .from("submission_versions")
        .select("id, version_number, original_filename, detected_type, size_bytes, scan_status, uploaded_at")
        .eq("submission_id", sub.id)
        .order("version_number", { ascending: false }),
      supabase
        .from("reviews")
        .select("internal_note")
        .eq("submission_id", sub.id)
        .is("superseded_at", null)
        .maybeSingle(),
    ]);

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Link
          href="/admin/submissions"
          className="text-xs font-semibold text-[#4338CA] hover:underline"
        >
          ← Back to Submissions
        </Link>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#4B5565]">
            Team Summary & Problem Statement
          </h2>
          <p className="mt-2 text-sm font-semibold text-[#17243A]">
            {psObj ? `PS-${psObj.ps_number}: ${psObj.title}` : "No problem statement"}
          </p>
          <div className="mt-4 overflow-x-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F6F8FB] text-xs font-semibold text-[#4B5565]">
                <tr>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Email</th>
                  <th className="px-4 py-2">Role</th>
                  <th className="px-4 py-2">Affiliation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(members ?? []).map((m, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2 font-medium">{m.full_name}</td>
                    <td className="px-4 py-2 text-[#4B5565]">{m.email}</td>
                    <td className="px-4 py-2">{m.is_leader ? "Leader" : "Member"}</td>
                    <td className="px-4 py-2 text-[#4B5565]">{m.affiliation || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <AdminReviewClient
          submissionId={sub.id}
          teamId={sub.team_id}
          teamName={teamObj?.team_name ?? "Team"}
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
