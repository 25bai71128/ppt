import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { formatIst } from "@/lib/time";

export default async function AdminAuditPage() {
  const { supabase, ctx } = await requireAdminPage({ currentPath: "/admin/audit" });

  const { data: logs, error: auditError } = await supabase
    .from("audit_logs")
    .select(
      "id, category, actor_id, action, entity_type, entity_id, before_data, after_data, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="border-b border-[var(--border-subtle)] pb-5">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Audit Logs
          </h1>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            Immutable operational trail. Some admin actions include free-text reasons;
            avoid including personal data. Security category is restricted to Super Admins.
          </p>
        </div>

        {auditError ? (
          <AlertBanner variant="error">
            Unable to load audit log entries right now. Please refresh to try again.
          </AlertBanner>
        ) : !logs || logs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--ink-navy)]">
              No audit log entries recorded yet.
            </p>
            <p className="mt-1 text-xs text-[var(--muted-soft)]">
              Team registrations, submissions, review decisions, exports, and settings
              changes will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-white">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Operational audit log entries</caption>
              <thead className="bg-[var(--bg-soft)] font-semibold text-[var(--muted-soft)]">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Time (IST)
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Action
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Entity
                  </th>
                  <th scope="col" className="px-4 py-3">
                    After
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(logs ?? []).map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[var(--muted-soft)]">
                      {formatIst(log.created_at)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold uppercase text-[var(--ink-navy)]">
                      {log.category}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[var(--ink-navy)]">
                      {log.action}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[var(--muted-soft)]">
                      {log.entity_type}{" "}
                      {log.entity_id ? `#${log.entity_id.slice(0, 8)}` : ""}
                    </td>
                    <td className="max-w-xs break-all px-4 py-2.5 font-mono text-[var(--muted-soft)] sm:max-w-md">
                      {log.after_data ? JSON.stringify(log.after_data) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
