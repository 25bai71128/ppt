import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { formatIst } from "@/lib/time";

export default async function AdminAuditPage() {
  const { supabase, ctx } = await requireAdminPage({ currentPath: "/admin/audit" });

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("id, category, actor_id, action, entity_type, entity_id, before_data, after_data, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-bold text-[#17243A]">Audit Logs</h1>
          <p className="mt-1 text-xs text-[#4B5565]">
            Immutable, PII-free operational trail. Security category is restricted to Super Admins.
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F8FB] font-semibold text-[#4B5565]">
              <tr>
                <th className="px-4 py-3">Time (IST)</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(logs ?? []).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-[#4B5565]">
                    {formatIst(log.created_at)}
                  </td>
                  <td className="px-4 py-2.5 font-semibold uppercase">{log.category}</td>
                  <td className="px-4 py-2.5 font-mono">{log.action}</td>
                  <td className="px-4 py-2.5 font-mono text-[#4B5565]">
                    {log.entity_type} {log.entity_id ? `#${log.entity_id.slice(0, 8)}` : ""}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#4B5565]">
                    {log.after_data ? JSON.stringify(log.after_data) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
