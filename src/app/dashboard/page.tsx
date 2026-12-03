import { redirect } from "next/navigation";
import Link from "next/link";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSettings, getWindowStates } from "@/lib/settings";
import { DashboardClient } from "@/components/DashboardClient";

function DashboardLoadError() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
      <AlertBanner variant="error">
        Unable to load your dashboard data. Please try again.
      </AlertBanner>
      <Link
        href="/dashboard"
        className="inline-flex rounded-md border border-[var(--border-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--indigo)] hover:bg-[var(--bg-soft)]"
      >
        Retry
      </Link>
    </main>
  );
}

export default async function DashboardPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  const [settings, windows, teamResult] = await Promise.all([
    getPublicSettings(),
    getWindowStates(),
    supabase
      .from("teams")
      .select("id, team_name, selected_ps_id, ps_selected_at")
      .eq("leader_user_id", user.id)
      .maybeSingle(),
  ]);
  if (teamResult.error) {
    return <DashboardLoadError />;
  }
  const team = teamResult.data;

  const [memberResult, psResult, subResult, versionResult, overrideResult] =
    await Promise.all([
      team
        ? supabase
            .from("team_members")
            .select("full_name, email, is_leader, affiliation")
            .eq("team_id", team.id)
            .order("is_leader", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("problem_statements")
        .select("id, ps_number, slug, title, domains!inner(name, status)")
        .eq("status", "published")
        .order("ps_number", { ascending: true }),
      supabase.rpc("my_submission"),
      supabase.rpc("my_version_items"),
      team
        ? supabase.rpc("has_override", { p_team: team.id })
        : Promise.resolve({ data: false, error: null }),
    ]);

  if (
    memberResult.error ||
    psResult.error ||
    subResult.error ||
    versionResult.error ||
    overrideResult.error
  ) {
    return <DashboardLoadError />;
  }

  const memberRows = memberResult.data;
  const psRows = psResult.data;
  const subRows = subResult.data;
  const versionRows = versionResult.data;
  const hasOverride = Boolean(overrideResult.data);

  const publishedStatements = (psRows ?? [])
    .filter((ps) => {
      const dom = Array.isArray(ps.domains) ? ps.domains[0] : ps.domains;
      return dom?.status === "published";
    })
    .map((ps) => {
      const dom = Array.isArray(ps.domains) ? ps.domains[0] : ps.domains;
      return {
        id: ps.id,
        ps_number: ps.ps_number,
        slug: ps.slug,
        title: ps.title,
        domain_name: dom?.name ?? "",
      };
    });

  const submission =
    subRows && subRows.length > 0
      ? (subRows[0] as {
          status: string;
          confirmation_code: string;
          submitted_at: string;
          version_number: number;
          original_filename: string;
        })
      : null;

  return (
    <DashboardClient
      userEmail={user.email || ""}
      emailVerified={Boolean(user.email_confirmed_at)}
      registrationOpen={windows.registrationOpen}
      submissionOpen={windows.submissionOpen}
      hasOverride={hasOverride}
      eventTimezone={settings.event_timezone}
      registrationClosesAt={settings.registration_closes_at}
      submissionClosesAt={settings.submission_closes_at}
      maxFileBytes={settings.max_file_bytes}
      team={team ?? null}
      members={(memberRows ?? []).map((m) => ({
        full_name: m.full_name,
        email: m.email,
        is_leader: m.is_leader,
        affiliation: m.affiliation ?? "",
      }))}
      publishedStatements={publishedStatements}
      submission={submission}
      versions={(versionRows ?? []).map(
        (version: {
          version_id: string;
          version_number: number;
          original_filename: string;
          uploaded_at: string;
          size_bytes: number;
          scan_status?: string;
        }) => ({
          version_id: version.version_id,
          version_number: version.version_number,
          original_filename: version.original_filename,
          uploaded_at: version.uploaded_at,
          size_bytes: version.size_bytes,
          isUnscanned: version.scan_status === "skipped",
        })
      )}
    />
  );
}
