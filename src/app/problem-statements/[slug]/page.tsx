import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { renderSafeMarkdown } from "@/lib/security/markdown";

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
  const { data: ps } = await supabase
    .from("problem_statements")
    .select(
      "id, ps_number, slug, title, short_description, body_markdown, published_at, domains!inner(name, slug, status)"
    )
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (!ps) {
    notFound();
  }

  const domainObj = Array.isArray(ps.domains) ? ps.domains[0] : ps.domains;
  if (!domainObj || domainObj.status !== "published") {
    notFound();
  }

  const sanitizedHtml = renderSafeMarkdown(ps.body_markdown || "");

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link
        href="/problem-statements"
        className="text-sm font-semibold text-[#4338CA] hover:underline"
      >
        ← Back to Problem Statements
      </Link>

      <article className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded bg-[#EEF2FF] px-2.5 py-1 text-[#4338CA]">
            {domainObj.name}
          </span>
          <span className="rounded bg-[#F6F8FB] px-2.5 py-1 text-[#4B5565]">
            PS-{ps.ps_number}
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-[#17243A] sm:text-3xl">
          {ps.title}
        </h1>

        {ps.short_description && (
          <p className="mt-3 text-base text-[#4B5565]">{ps.short_description}</p>
        )}

        <hr className="my-6 border-[#E2E8F0]" />

        <div
          className="markdown-prose"
          // Rendered strictly from sanitised Markdown with raw HTML escaped & external images disabled (§10)
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] p-4">
          <p className="text-sm text-[#4B5565]">
            Ready to work on this challenge? Select it from your team dashboard.
          </p>
          <Link
            href="/dashboard"
            className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3]"
          >
            Open Team Dashboard
          </Link>
        </div>
      </article>
    </div>
  );
}
