import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { AlertBanner } from "@/components/ui/AlertBanner";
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

  const { data: rows, count, error: submissionsError } = await query;
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
              Submissions
            </h1>
            <p className="mt-1 text-xs text-[var(--muted-soft)]">
              Showing {rows?.length ?? 0} of {count ?? 0} submissions ({PAGE_SIZE} per
              page). Eligibility data is never displayed.
            </p>
          </div>
        </div>

        <form
          method="GET"
          className="flex flex-col gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-4 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 w-full sm:flex-1">
            <label
              htmlFor="sub-search"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Search Team or Confirmation Code
            </label>
            <input
              id="sub-search"
              type="search"
              name="q"
              defaultValue={trimmedQ}
              placeholder="Team name or confirmation code..."
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>

          <div className="w-full sm:w-48">
            <label
              htmlFor="sub-status"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Status
            </label>
            <select
              id="sub-status"
              name="status"
              defaultValue={status}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            >
              <option value="all">All Statuses</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under Review</option>
              <option value="selected">Selected</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <button
            type="submit"
            className="w-full rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 sm:w-auto"
          >
            Filter
          </button>
        </form>

        {submissionsError ? (
          <AlertBanner variant="error">
            Unable to load submissions right now. Please refresh to try again.
          </AlertBanner>
        ) : !rows || rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-10 text-center text-sm text-[var(--muted-soft)]">
            No submissions match your search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Submitted team decks</caption>
              <thead className="bg-[var(--bg-soft)] text-xs font-semibold text-[var(--muted-soft)]">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Team
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Code
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Problem Statement
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Submitted
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Review
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rows.map((row) => {
                  const teamObj = Array.isArray(row.teams) ? row.teams[0] : row.teams;
                  const psObj = Array.isArray(teamObj?.problem_statements)
                    ? teamObj.problem_statements[0]
                    : teamObj?.problem_statements;
                  return (
                    <tr key={row.id} className="hover:bg-[var(--bg-soft)]">
                      <td className="px-4 py-3 font-semibold text-[var(--ink-navy)]">
                        {teamObj?.team_name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.confirmation_code}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--muted-soft)]">
                        {psObj ? `PS-${psObj.ps_number}: ${psObj.title}` : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status as PortalStatus} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--muted-soft)]">
                        {formatIst(row.submitted_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/submissions/${row.id}`}
                          className="whitespace-nowrap font-semibold text-[var(--indigo)] hover:underline"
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

        <nav
          aria-label="Submissions pagination"
          className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--muted-soft)]"
        >
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={`/admin/submissions?q=${encodeURIComponent(trimmedQ)}&status=${encodeURIComponent(status)}&page=${page - 1}`}
                className="rounded border border-[var(--border-strong)] bg-white px-3 py-1.5 font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={`/admin/submissions?q=${encodeURIComponent(trimmedQ)}&status=${encodeURIComponent(status)}&page=${page + 1}`}
                className="rounded border border-[var(--border-strong)] bg-white px-3 py-1.5 font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
              >
                Next
              </Link>
            )}
          </div>
        </nav>
      </div>
    </div>
  );
}
