import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";

export default async function AdminOverviewPage() {
  const { supabase, ctx } = await requireAdminPage({ currentPath: "/admin" });

  const [
    { count: teamsCount },
    { count: totalSubs },
    { count: submittedCount },
    { count: underReviewCount },
    { count: selectedCount },
    { count: rejectedCount },
  ] = await Promise.all([
    supabase.from("teams").select("id", { count: "exact", head: true }),
    supabase.from("submissions").select("id", { count: "exact", head: true }),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "submitted"),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "under_review"),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "selected"),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "rejected"),
  ]);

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
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#17243A]">Admin Overview</h1>
            <p className="mt-1 text-sm text-[#4B5565]">
              MFA AAL2 verified ·{" "}
              {ctx.recentlyReauthenticated
                ? "Recent re-auth active (10 min window)"
                : "Re-authenticate via MFA before sensitive actions"}
            </p>
          </div>
          {!ctx.recentlyReauthenticated && (
            <Link
              href="/admin/mfa?next=/admin"
              className="rounded-md border border-[#4338CA] px-3.5 py-2 text-xs font-semibold text-[#4338CA] hover:bg-[#EEF2FF]"
            >
              Refresh MFA Re-auth
            </Link>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {cards.map((c) => (
            <div key={c.label} className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-xs font-medium text-[#4B5565]">{c.label}</p>
              <p className="mt-2 text-2xl font-bold text-[#17243A]">{c.value}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F6F8FB] p-5 text-sm text-[#4B5565]">
          <p className="font-semibold text-[#17243A]">Quick Actions</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link
              href="/admin/submissions"
              className="rounded-md bg-[#4338CA] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3730A3]"
            >
              Review Submissions
            </Link>
            <Link
              href="/admin/export"
              className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#17243A] hover:bg-[#F1F5F9]"
            >
              Export Decisions CSV
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
