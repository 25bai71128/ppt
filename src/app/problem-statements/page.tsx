import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function ProblemStatementsPage({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string }>;
}) {
  const { domain: domainFilter } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const { data: domains } = await supabase
    .from("domains")
    .select("id, name, slug")
    .eq("status", "published")
    .order("display_order", { ascending: true });

  const { data: statements } = await supabase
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
      <h1 className="text-2xl font-bold text-[#17243A] sm:text-3xl">
        Problem Statements
      </h1>
      <p className="mt-1 text-sm text-[#4B5565]">
        Select a problem statement on your team dashboard after completing registration.
      </p>

      {domains && domains.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/problem-statements"
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
              !selectedDomain
                ? "border-[#4338CA] bg-[#4338CA] text-white"
                : "border-[#CBD5E1] bg-white text-[#17243A] hover:bg-[#F6F8FB]"
            }`}
          >
            All Domains
          </Link>
          {domains.map((d) => (
            <Link
              key={d.id}
              href={`/problem-statements?domain=${encodeURIComponent(d.slug)}`}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                selectedDomain?.id === d.id
                  ? "border-[#4338CA] bg-[#4338CA] text-white"
                  : "border-[#CBD5E1] bg-white text-[#17243A] hover:bg-[#F6F8FB]"
              }`}
            >
              {d.name}
            </Link>
          ))}
        </div>
      )}

      {visibleStatements.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F6F8FB] p-10 text-center">
          <p className="text-sm font-medium text-[#17243A]">
            No published problem statements match this view yet.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {visibleStatements.map((ps) => {
            const dom = domainMap.get(ps.domain_id);
            return (
              <Link
                key={ps.id}
                href={`/problem-statements/${encodeURIComponent(ps.slug)}`}
                className="rounded-xl border border-[#E2E8F0] bg-white p-6 transition hover:border-[#4338CA]"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#7656D6]">
                  <span>{dom?.name}</span>
                  <span>PS-{ps.ps_number}</span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-[#17243A]">{ps.title}</h2>
                <p className="mt-2 text-sm text-[#4B5565] line-clamp-3">
                  {ps.short_description || "Read full problem statement brief."}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
