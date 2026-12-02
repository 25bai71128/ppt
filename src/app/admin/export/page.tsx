import Link from "next/link";
import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default async function AdminExportPage() {
  const { ctx } = await requireAdminPage({ currentPath: "/admin/export" });

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="max-w-3xl rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Export Decisions CSV
          </h1>
          <p className="mt-2 text-sm text-[var(--muted-soft)]">
            Result emails are sent <strong>manually outside the portal</strong>. This
            export contains strictly three columns:{" "}
            <code className="font-mono text-[var(--ink-navy)]">team_name</code>,{" "}
            <code className="font-mono text-[var(--ink-navy)]">leader_email</code>, and{" "}
            <code className="font-mono text-[var(--ink-navy)]">decision</code>. Every
            export is rate-limited (5/hr) and audited.
          </p>

          {!ctx.recentlyReauthenticated && (
            <AlertBanner variant="warning" className="mt-4">
              <span>
                CSV export requires MFA re-authentication within the last 10 minutes.{" "}
              </span>
              <Link
                href="/admin/mfa?next=/admin/export"
                className="font-semibold text-[var(--indigo)] underline"
              >
                Re-authenticate via MFA →
              </Link>
            </AlertBanner>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/api/admin/export?decision=selected"
              className="rounded-md bg-[var(--success)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              Download Selected Teams CSV
            </a>
            <a
              href="/api/admin/export?decision=rejected"
              className="rounded-md bg-[var(--danger)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              Download Rejected Teams CSV
            </a>
            <a
              href="/api/admin/export?decision=both"
              className="rounded-md bg-[var(--indigo)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95"
            >
              Download Both Decisions CSV
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
