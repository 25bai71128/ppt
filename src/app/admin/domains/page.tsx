import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AdminDomainsClient } from "@/components/AdminDomainsClient";

export default async function AdminDomainsPage() {
  const { supabase, ctx } = await requireAdminPage({ currentPath: "/admin/domains" });
  const { data: domains } = await supabase
    .from("domains")
    .select("id, name, slug, description, display_order, status")
    .order("display_order", { ascending: true });

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Manage Domains
        </h1>
        <AdminDomainsClient domains={domains ?? []} />
      </div>
    </div>
  );
}
