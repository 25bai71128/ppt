import Link from "next/link";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function DomainsPage() {
  const supabase = await createServerSupabaseClient();

  const { data: domains, error: domainsError } = await supabase
    .from("domains")
    .select("id, name, slug, description, display_order")
    .eq("status", "published")
    .order("display_order", { ascending: true });

  const { data: psRows, error: psError } = await supabase
    .from("problem_statements")
    .select("id, domain_id")
    .eq("status", "published");

  const counts = new Map<string, number>();
  for (const ps of psRows ?? []) {
    counts.set(ps.domain_id, (counts.get(ps.domain_id) ?? 0) + 1);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)] sm:text-3xl">
            Challenge Domains
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-soft)]">
            Published hackathon tracks and problem statement areas.
          </p>
        </div>
        <Link
          href="/problem-statements"
          className="rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95"
        >
          Browse All Problem Statements
        </Link>
      </div>

      {domainsError || psError ? (
        <AlertBanner variant="error" className="mt-8">
          Unable to load challenge domains right now. Please refresh in a moment.
        </AlertBanner>
      ) : !domains || domains.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink-navy)]">
            No challenge domains are published yet.
          </p>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            Organisers will publish tracks here prior to challenge selection. Meanwhile,
            review the portal schedule on the{" "}
            <Link href="/" className="font-semibold text-[var(--indigo)] underline">
              home page
            </Link>{" "}
            or prepare your account in{" "}
            <Link href="/dashboard" className="font-semibold text-[var(--indigo)] underline">
              Team Dashboard
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="mt-8 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-white">
          {domains.map((d, index) => {
            const count = counts.get(d.id) ?? 0;
            const label =
              count === 1
                ? "1 published problem statement"
                : `${count} published problem statements`;

            return (
              <Link
                key={d.id}
                href={`/problem-statements?domain=${encodeURIComponent(d.slug)}`}
                className="flex flex-col justify-between gap-3 p-5 transition hover:bg-[var(--bg-soft)] sm:flex-row sm:items-center sm:gap-6"
              >
                <div className="flex min-w-0 items-start gap-4">
                  <span className="font-mono mt-0.5 text-xs font-bold text-[var(--crimson)]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold text-[var(--ink-navy)]">
                      {d.name}
                    </h2>
                    <p className="mt-1 text-sm text-[var(--muted-soft)]">
                      {d.description || "Inspect published problem statements in this domain."}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[var(--indigo)]">
                  {label} →
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
