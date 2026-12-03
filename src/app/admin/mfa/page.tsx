import { redirect } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeNextPath } from "@/lib/security/redirect";
import AdminMfaForm from "./AdminMfaForm";

type AdminMfaPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};

function getAdminNextPath(rawNext: string | undefined): string {
  const safeNext = sanitizeNextPath(rawNext);
  return safeNext === "/admin" || safeNext.startsWith("/admin/")
    ? safeNext
    : "/admin";
}

export default async function AdminMfaPage({
  searchParams,
}: AdminMfaPageProps) {
  const { next } = await searchParams;
  const nextPath = getAdminNextPath(typeof next === "string" ? next : undefined);
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const mfaReturnPath = `/admin/mfa?next=${encodeURIComponent(nextPath)}`;
    redirect(`/login?next=${encodeURIComponent(mfaReturnPath)}`);
  }

  const { data: hasAdminAccount, error: adminAccountError } =
    await supabase.rpc("has_admin_account");

  if (adminAccountError) {
    return (
      <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Admin MFA Verification
          </h1>
          <AlertBanner variant="error" className="mt-4">
            Unable to verify admin access. Please try again.
          </AlertBanner>
        </div>
      </div>
    );
  }

  if (!hasAdminAccount) {
    return (
      <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Unauthorised
          </h1>
          <AlertBanner variant="error" className="mt-4">
            <p>This account does not have admin privileges.</p>
          </AlertBanner>
        </div>
      </div>
    );
  }

  const { data: factorList, error: factorListError } =
    await supabase.auth.mfa.listFactors();

  if (factorListError) {
    return (
      <div className="mx-auto max-w-md px-3 py-10 sm:px-6">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-4 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
            Admin MFA Verification
          </h1>
          <AlertBanner variant="error" className="mt-4">
            Unable to check MFA status. Please refresh to try again.
          </AlertBanner>
        </div>
      </div>
    );
  }

  const verifiedFactor = (factorList.totp ?? []).find(
    (factor) => factor.status === "verified"
  );

  return (
    <AdminMfaForm
      verifiedFactorId={verifiedFactor?.id ?? null}
      nextPath={nextPath}
    />
  );
}
