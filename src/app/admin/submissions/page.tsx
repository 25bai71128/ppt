import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { formatIst } from "@/lib/time";

const PAGE_SIZE = 50;

export default async function AdminSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const { q = "", status = "all", page: pageParam = "1" } = await searchParams;
  const { supabase, ctx } = await requireAdminPage({
    currentPath: "/admin/submissions",
  });

  const page = Math.max(1, Number.parseInt(pageParam, 10) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = supabase
    .from("submissions")
    .select(
      "id, status, confirmation_code, submitted_at, reviewed_at, teams!inner(id, team_name, problem_statements(ps_number, title))",
      { count: "exact" }
    )
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .range(from, to);

  if (
    status === "submitted" ||
    status === "under_review" ||
    status === "selected" ||
    status === "rejected"
  ) {
    query = query.eq("status", status);
  }

  const trimmedQ = q.trim();
  if (trimmedQ) {
    // Search by confirmation_code or team_name (server-side)
    query = query.or(
      `confirmation_code.ilike.%${trimmedQ}%,teams.team_name.ilike.%${trimmedQ}%`
    );
  }

  const { data: rows, count } = await query;
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#17243A]">Submissions</h1>
            <p className="mt-1 text-xs text-[#4B5565]">
              Showing {rows?.length ?? 0} of {count ?? 0} submissions (50 per page). Eligibility
              data is never displayed.
            </p>
          </div>
        </div>

        <form method="GET" className="flex flex-wrap gap-3 rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-4">
          <input
            type="search"
            name="q"
            defaultValue={trimmedQ}
            placeholder="Search team name or confirmation code..."
            className="min-w-60 flex-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
          />
          <select
            name="status"
            defaultValue={status}
            aria-label="Filter by status"
            className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="selected">Selected</option>
            <option value="rejected">Rejected</option>
          </select>
          <button
            type="submit"
            className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3]"
          >
            Filter
          </button>
        </form>

        {!rows || rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F6F8FB] p-10 text-center text-sm text-[#4B5565]">
            No submissions match your search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F6F8FB] text-xs font-semibold text-[#4B5565]">
                <tr>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Problem Statement</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.map((row) => {
                  const teamObj = Array.isArray(row.teams) ? row.teams[0] : row.teams;
                  const psObj = Array.isArray(teamObj?.problem_statements)
                    ? teamObj.problem_statements[0]
                    : teamObj?.problem_statements;
                  return (
                    <tr key={row.id} className="hover:bg-[#F6F8FB]">
                      <td className="px-4 py-3 font-semibold text-[#17243A]">
                        {teamObj?.team_name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{row.confirmation_code}</td>
                      <td className="px-4 py-3 text-xs text-[#4B5565]">
                        {psObj ? `PS-${psObj.ps_number}: ${psObj.title}` : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status as PortalStatus} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[#4B5565]">
                        {formatIst(row.submitted_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/submissions/${row.id}`}
                          className="font-semibold text-[#4338CA] hover:underline"
                        >
                          Open →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-[#4B5565]">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={`/admin/submissions?q=${encodeURIComponent(trimmedQ)}&status=${encodeURIComponent(status)}&page=${page - 1}`}
                className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#17243A]"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={`/admin/submissions?q=${encodeURIComponent(trimmedQ)}&status=${encodeURIComponent(status)}&page=${page + 1}`}
                className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#17243A]"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
