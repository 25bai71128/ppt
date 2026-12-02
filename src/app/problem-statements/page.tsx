import Link from "next/link";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function ProblemStatementsPage({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string }>;
}) {
  const { domain: domainFilter } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const { data: domains, error: domainsError } = await supabase
    .from("domains")
    .select("id, name, slug")
    .eq("status", "published")
    .order("display_order", { ascending: true });

  const { data: statements, error: statementsError } = await supabase
    .from("problem_statements")
    .select("id, domain_id, ps_number, slug, title, short_description")
    .eq("status", "published")
    .order("ps_number", { ascending: true });

  const domainMap = new Map((domains ?? []).map((d) => [d.id, d]));
  const selectedDomain = (domains ?? []).find((d) => d.slug === domainFilter);

  const visibleStatements = (statements ?? []).filter((ps) => {
    if (!domainMap.has(ps.domain_id)) return false;
    if (selectedDomain && ps.domain_id !== selectedDomain.id) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="border-b border-[var(--border-subtle)] pb-6">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)] sm:text-3xl">
          Problem Statements
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-soft)]">
          Review challenge briefs below, then select and lock one statement on your team dashboard.
        </p>

        {domains && domains.length > 0 && (
          <nav aria-label="Filter by domain" className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/problem-statements"
              aria-current={!selectedDomain ? "page" : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                !selectedDomain
                  ? "border-[var(--indigo)] bg-[var(--indigo)] text-white"
                  : "border-[var(--border-strong)] bg-white text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
              }`}
            >
              All Domains
            </Link>
            {domains.map((d) => {
              const active = selectedDomain?.id === d.id;
              return (
                <Link
                  key={d.id}
                  href={`/problem-statements?domain=${encodeURIComponent(d.slug)}`}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[var(--indigo)] bg-[var(--indigo)] text-white"
                      : "border-[var(--border-strong)] bg-white text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
                  }`}
                >
                  {d.name}
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {domainsError || statementsError ? (
        <AlertBanner variant="error" className="mt-8">
          Unable to load problem statements right now. Please refresh in a moment.
        </AlertBanner>
      ) : visibleStatements.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink-navy)]">
            {selectedDomain
              ? `No published problem statements exist in ${selectedDomain.name} yet.`
              : "No problem statements are published yet."}
          </p>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            {selectedDomain ? (
              <>
                Try another track or{" "}
                <Link
                  href="/problem-statements"
                  className="font-semibold text-[var(--indigo)] underline"
                >
                  view all domains
                </Link>
                .
              </>
            ) : (
              "Published challenge briefs will appear here before problem statement selection opens."
            )}
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--border-subtle)] sm:grid-cols-2">
          {visibleStatements.map((ps) => {
            const dom = domainMap.get(ps.domain_id);
            return (
              <Link
                key={ps.id}
                href={`/problem-statements/${encodeURIComponent(ps.slug)}`}
                className="group flex flex-col justify-between bg-white p-6 transition hover:bg-[var(--bg-soft)]"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span className="text-[var(--idc-violet)]">{dom?.name}</span>
                    <span className="font-mono text-[var(--muted-soft)]">
                      PS-{ps.ps_number}
                    </span>
                  </div>
                  <h2 className="font-display mt-2 text-lg font-bold text-[var(--ink-navy)] group-hover:text-[var(--indigo)]">
                    {ps.title}
                  </h2>
                  <p className="mt-2 text-sm text-[var(--muted-soft)] line-clamp-3">
                    {ps.short_description || "Read full problem statement brief."}
                  </p>
                </div>
                <span className="mt-4 text-xs font-semibold text-[var(--indigo)]">
                  Read brief →
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
