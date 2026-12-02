import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AdminRolesClient } from "@/components/AdminRolesClient";

export default async function AdminRolesPage() {
  const { ctx } = await requireAdminPage({
    superAdminOnly: true,
    currentPath: "/admin/admins",
  });

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Manage Admin Accounts
        </h1>
        <AdminRolesClient recentlyReauthenticated={ctx.recentlyReauthenticated} />
      </div>
    </div>
  );
}
