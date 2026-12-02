import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default async function AdminOverviewPage() {
  const { supabase, ctx } = await requireAdminPage({ currentPath: "/admin" });

  const [
    { count: teamsCount, error: teamsError },
    { count: totalSubs, error: totalError },
    { count: submittedCount, error: submittedError },
    { count: underReviewCount, error: underReviewError },
    { count: selectedCount, error: selectedError },
    { count: rejectedCount, error: rejectedError },
  ] = await Promise.all([
    supabase.from("teams").select("id", { count: "exact", head: true }),
    supabase.from("submissions").select("id", { count: "exact", head: true }),
    supabase
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "submitted"),
    supabase
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "under_review"),
    supabase
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "selected"),
    supabase
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "rejected"),
  ]);

  const hasQueryError = Boolean(
    teamsError ||
      totalError ||
      submittedError ||
      underReviewError ||
      selectedError ||
      rejectedError
  );

  const cards = [
    { label: "Registered Teams", value: teamsCount ?? 0 },
    { label: "Total Submissions", value: totalSubs ?? 0 },
    { label: "Submitted (New)", value: submittedCount ?? 0 },
    { label: "Under Review", value: underReviewCount ?? 0 },
    { label: "Selected", value: selectedCount ?? 0 },
    { label: "Rejected", value: rejectedCount ?? 0 },
  ];

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
              Admin Overview
            </h1>
            <p className="mt-1 text-sm text-[var(--muted-soft)]">
              MFA AAL2 verified ·{" "}
              {ctx.recentlyReauthenticated
                ? "Recent re-auth active (10 min window)"
                : "Re-authenticate via MFA before sensitive actions"}
            </p>
          </div>
          {!ctx.recentlyReauthenticated && (
            <Link
              href="/admin/mfa?next=/admin"
              className="rounded-md border border-[var(--indigo)] px-3.5 py-2 text-xs font-semibold text-[var(--indigo)] hover:bg-[#EEF2FF]"
            >
              Refresh MFA Re-auth
            </Link>
          )}
        </div>

        {hasQueryError && (
          <AlertBanner variant="error">
            Unable to load one or more summary metrics right now. Please refresh to try again.
          </AlertBanner>
        )}

        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {cards.map((c) => (
            <div
              key={c.label}
              className="rounded-lg border border-[var(--border-subtle)] bg-white p-4"
            >
              <p className="text-xs font-medium text-[var(--muted-soft)]">
                {c.label}
              </p>
              <p className="font-mono mt-2 text-2xl font-bold text-[var(--ink-navy)]">
                {c.value}
              </p>
            </div>
          ))}
        </div>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-5 text-sm text-[var(--muted-soft)]">
          <h2 className="font-display text-sm font-bold text-[var(--ink-navy)]">
            Quick Actions
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link
              href="/admin/submissions"
              className="rounded-md bg-[var(--indigo)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              Review Submissions
            </Link>
            <Link
              href="/admin/export"
              className="rounded-md border border-[var(--border-strong)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-page)]"
            >
              Export Decisions CSV
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
