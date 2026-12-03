import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { StatusBadge, type PortalStatus } from "@/components/StatusBadge";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { formatIst } from "@/lib/time";

const PAGE_SIZE = 50;

type SubmissionSearchRow = {
  id: string;
  status: string;
  confirmation_code: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  team_name: string;
  ps_number: number | null;
  ps_title: string | null;
  total_count: number | string;
};

export default async function AdminSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    page?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const q = Array.isArray(params.q) ? params.q[0] ?? "" : params.q ?? "";
  const status = Array.isArray(params.status)
    ? params.status[0] ?? "all"
    : params.status ?? "all";
  const pageParam = Array.isArray(params.page)
    ? params.page[0] ?? "1"
    : params.page ?? "1";
  const { supabase, ctx } = await requireAdminPage({
    currentPath: "/admin/submissions",
  });

  const page = Math.max(1, Math.min(100000, Number.parseInt(pageParam, 10) || 1));
  const trimmedQ = q.trim();
  const statusFilter =
    status === "submitted" ||
    status === "under_review" ||
    status === "selected" ||
    status === "rejected"
      ? status
      : "all";
  const { data: searchRows, error: submissionsError } = await supabase.rpc(
    "admin_search_submissions",
    {
      p_query: trimmedQ,
      p_status: statusFilter,
      p_page: page,
      p_page_size: PAGE_SIZE,
    }
  );
  const rows = searchRows as SubmissionSearchRow[] | null;
  const count = Number(rows?.[0]?.total_count ?? 0);
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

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
              Showing {rows?.length ?? 0} of {count} submissions ({PAGE_SIZE} per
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
                  return (
                    <tr key={row.id} className="hover:bg-[var(--bg-soft)]">
                      <td className="px-4 py-3 font-semibold text-[var(--ink-navy)]">
                        {row.team_name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.confirmation_code}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--muted-soft)]">
                        {row.ps_number
                          ? `PS-${row.ps_number}: ${row.ps_title}`
                          : "—"}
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
