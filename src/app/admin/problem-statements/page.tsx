import { requireAdminPage } from "@/lib/security/require-admin";
import { AdminNav } from "@/components/AdminNav";
import { AdminPsClient } from "@/components/AdminPsClient";
import { AlertBanner } from "@/components/ui/AlertBanner";

export default async function AdminProblemStatementsPage() {
  const { supabase, ctx } = await requireAdminPage({
    currentPath: "/admin/problem-statements",
  });

  const [domainsResult, statementsResult] = await Promise.all([
    supabase
      .from("domains")
      .select("id, name")
      .order("display_order", { ascending: true }),
    supabase
      .from("problem_statements")
      .select(
        "id, domain_id, ps_number, slug, title, short_description, body_markdown, status"
      )
      .order("ps_number", { ascending: true }),
  ]);
  const loadError = domainsResult.error || statementsResult.error;

  return (
    <div>
      <AdminNav isSuperAdmin={ctx.isSuperAdmin} />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          Manage Problem Statements
        </h1>
        {loadError ? (
          <AlertBanner variant="error">
            Unable to load the problem statement catalog. Please refresh to try again.
          </AlertBanner>
        ) : (
          <AdminPsClient
            domains={domainsResult.data ?? []}
            statements={statementsResult.data ?? []}
          />
        )}
      </div>
    </div>
  );
}
