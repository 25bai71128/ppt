import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSettings, getWindowStates } from "@/lib/settings";
import { DashboardClient } from "@/components/DashboardClient";

export default async function DashboardPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  const [settings, windows, { data: team }] = await Promise.all([
    getPublicSettings(),
    getWindowStates(),
    supabase
      .from("teams")
      .select("id, team_name, selected_ps_id, ps_selected_at")
      .eq("leader_user_id", user.id)
      .maybeSingle(),
  ]);

  const [{ data: memberRows }, { data: psRows }, { data: subRows }, { data: versionRows }] =
    await Promise.all([
      team
        ? supabase
            .from("team_members")
            .select("full_name, email, is_leader, affiliation")
            .eq("team_id", team.id)
            .order("is_leader", { ascending: false })
        : Promise.resolve({ data: [] }),
      supabase
        .from("problem_statements")
        .select("id, ps_number, slug, title, domains!inner(name, status)")
        .eq("status", "published")
        .order("ps_number", { ascending: true }),
      supabase.rpc("my_submission"),
      supabase.rpc("my_version_items"),
    ]);

  let hasOverride = false;
  if (team) {
    const { data: ovData } = await supabase.rpc("has_override", {
      p_team: team.id,
    });
    hasOverride = Boolean(ovData);
  }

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
      versions={(versionRows ?? []) as Array<{
        version_id: string;
        version_number: number;
        original_filename: string;
        uploaded_at: string;
        size_bytes: number;
      }>}
    />
  );
}
