import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { renderSafeMarkdown } from "@/lib/security/markdown";

function shiftMarkdownHeadings(html: string): string {
  // Keep one <h1> on the page for the problem statement title by shifting markdown h1..h5 down one level.
  return html.replace(
    /<(\/?)h([1-5])\b([^>]*)>/gi,
    (_match, slash: string, level: string, attrs: string) =>
      `<${slash}h${Number(level) + 1}${attrs}>`
  );
}

export default async function ProblemStatementDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Slug-only public lookup (§3, §10)
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) {
    notFound();
  }

  const supabase = await createServerSupabaseClient();
  const { data: ps, error } = await supabase
    .from("problem_statements")
    .select(
      "id, ps_number, slug, title, short_description, body_markdown, published_at, domains!inner(name, slug, status)"
    )
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load problem statement: ${error.message}`);
  }

  if (!ps) {
    notFound();
  }

  const domainObj = Array.isArray(ps.domains) ? ps.domains[0] : ps.domains;
  if (!domainObj || domainObj.status !== "published") {
    notFound();
  }

  const sanitizedHtml = shiftMarkdownHeadings(
    renderSafeMarkdown(ps.body_markdown || "")
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link
        href="/problem-statements"
        className="inline-block text-sm font-semibold text-[var(--indigo)] hover:underline"
      >
        ← Back to Problem Statements
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-12 lg:items-start">
        <article className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-white p-6 sm:p-8 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-[var(--indigo)]">
              {domainObj.name}
            </span>
            <span className="font-mono rounded border border-[var(--border-subtle)] bg-[var(--bg-soft)] px-2.5 py-1 text-[var(--muted-soft)]">
              PS-{ps.ps_number}
            </span>
          </div>

          <h1 className="font-display mt-4 text-2xl font-bold text-[var(--ink-navy)] sm:text-3xl">
            {ps.title}
          </h1>

          {ps.short_description && (
            <p className="mt-3 text-base leading-relaxed text-[var(--muted-soft)]">
              {ps.short_description}
            </p>
          )}

          <hr className="my-6 border-[var(--border-subtle)]" />

          <div
            className="markdown-prose"
            // Rendered strictly from sanitised Markdown with raw HTML escaped & external images disabled (§10)
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />
        </article>

        <aside
          aria-label="Problem statement selection"
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)] p-5 lg:col-span-4"
        >
          <h2 className="font-display text-sm font-bold text-[var(--ink-navy)]">
            Select This Statement
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted-soft)]">
            Team leaders choose and confirm one problem statement from the team dashboard.
            Selection is final once locked.
          </p>
          <dl className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--muted-soft)]">Statement Code</dt>
              <dd className="font-mono font-semibold text-[var(--ink-navy)]">
                PS-{ps.ps_number}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--muted-soft)]">Domain</dt>
              <dd className="font-semibold text-[var(--ink-navy)]">
                {domainObj.name}
              </dd>
            </div>
          </dl>
          <Link
            href="/dashboard"
            className="mt-5 block w-full rounded-md bg-[var(--indigo)] px-4 py-2.5 text-center text-sm font-semibold text-white hover:opacity-95"
          >
            Open Team Dashboard
          </Link>
        </aside>
      </div>
    </div>
  );
}
