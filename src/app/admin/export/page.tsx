import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";

export default async function AdminExportPage() {
  const { ctx } = await requireAdminPage({ currentPath: "/admin/export" });

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h1 className="text-2xl font-bold text-[#17243A]">Export Decisions CSV</h1>
          <p className="mt-2 text-sm text-[#4B5565]">
            Result emails are sent <strong>manually outside the portal</strong>. This export
            contains strictly three columns: <code>team_name</code>, <code>leader_email</code>,
            and <code>decision</code>. Every export is rate-limited (5/hr) and audited.
          </p>

          {!ctx.recentlyReauthenticated && (
            <div className="mt-4 rounded-lg border border-[#F3D08A] bg-[#FEF7E6] p-4 text-xs text-[#8A5A0B]">
              CSV export requires MFA re-authentication within the last 10 minutes.{" "}
              <Link href="/admin/mfa?next=/admin/export" className="font-semibold text-[#4338CA] underline">
                Re-authenticate via MFA →
              </Link>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/api/admin/export?decision=selected"
              className="rounded-md bg-[#0F6E4A] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              Download Selected Teams CSV
            </a>
            <a
              href="/api/admin/export?decision=rejected"
              className="rounded-md bg-[#B42318] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              Download Rejected Teams CSV
            </a>
            <a
              href="/api/admin/export?decision=both"
              className="rounded-md bg-[#4338CA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3]"
            >
              Download Both Decisions CSV
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
