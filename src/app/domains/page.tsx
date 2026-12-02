import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function DomainsPage() {
  const supabase = await createServerSupabaseClient();

  const { data: domains } = await supabase
    .from("domains")
    .select("id, name, slug, description, display_order")
    .eq("status", "published")
    .order("display_order", { ascending: true });

  const { data: psRows } = await supabase
    .from("problem_statements")
    .select("id, domain_id")
    .eq("status", "published");

  const counts = new Map<string, number>();
  for (const ps of psRows ?? []) {
    counts.set(ps.domain_id, (counts.get(ps.domain_id) ?? 0) + 1);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#17243A] sm:text-3xl">
            Challenge Domains
          </h1>
          <p className="mt-1 text-sm text-[#4B5565]">
            Published hackathon tracks and problem statement areas.
          </p>
        </div>
        <Link
          href="/problem-statements"
          className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3]"
        >
          Browse All Problem Statements
        </Link>
      </div>

      {!domains || domains.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F6F8FB] p-10 text-center">
          <p className="text-sm font-medium text-[#17243A]">
            No domains are published yet.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {domains.map((d) => (
            <Link
              key={d.id}
              href={`/problem-statements?domain=${encodeURIComponent(d.slug)}`}
              className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-6 transition hover:border-[#4338CA]"
            >
              <div>
                <h2 className="text-lg font-bold text-[#17243A]">{d.name}</h2>
                <p className="mt-2 text-sm text-[#4B5565]">
                  {d.description || "View published problem statements in this domain."}
                </p>
              </div>
              <p className="mt-4 text-xs font-semibold text-[#4338CA]">
                {counts.get(d.id) ?? 0} published problem statement(s) →
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
