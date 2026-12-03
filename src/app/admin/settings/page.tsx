import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AdminSettingsClient } from "@/components/AdminSettingsClient";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default async function AdminSettingsPage() {
  const { supabase, ctx } = await requireAdminPage({ currentPath: "/admin/settings" });
  const { data: settings, error } = await supabase
    .from("site_settings")
    .select("key, value")
    .order("key", { ascending: true });

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Event Settings & Time Windows
        </h1>
        {error ? (
          <AlertBanner variant="error">
            Unable to load event settings. Please refresh to try again.
          </AlertBanner>
        ) : (
          <AdminSettingsClient
            settings={settings ?? []}
            isSuperAdmin={ctx.isSuperAdmin}
            recentlyReauthenticated={ctx.recentlyReauthenticated}
          />
        )}
      </div>
    </div>
  );
}
