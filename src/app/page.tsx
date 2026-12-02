import Link from "next/link";
import { ArrowRight, Calendar, FileCheck2, ShieldCheck, Users } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSettings, getWindowStates } from "@/lib/settings";
import { formatBytes, formatIst } from "@/lib/time";

export default async function HomePage() {
  const [settings, windows, supabase] = await Promise.all([
    getPublicSettings(),
    getWindowStates(),
    createServerSupabaseClient(),
  ]);

  const { data: domains } = await supabase
    .from("domains")
    .select("id, name, slug, description")
    .eq("status", "published")
    .order("display_order", { ascending: true });

  return (
    <div className="bg-white">
      <section className="border-b border-[#E2E8F0] bg-[#F6F8FB]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4338CA]">
            <span>Chandigarh University × Indian Data Club</span>
          </p>
          <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight text-[#17243A] sm:text-5xl">
            {settings.event_name}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#4B5565] sm:text-lg">
            {settings.event_tagline}
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-md bg-[#4338CA] px-5 py-3 text-sm font-semibold text-white hover:bg-[#3730A3]"
            >
              <span>Team Dashboard & Registration</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/problem-statements"
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-5 py-3 text-sm font-semibold text-[#17243A] hover:bg-[#F1F5F9]"
            >
              <span>Browse Problem Statements</span>
            </Link>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#4B5565]">
                <Calendar className="h-4 w-4 text-[#4338CA]" aria-hidden="true" />
                <span>Registration Window</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-[#17243A]">
                {windows.registrationOpen ? "Open now" : "Closed"}
              </p>
              <p className="mt-1 text-xs text-[#4B5565]">
                Closes {formatIst(settings.registration_closes_at)}
              </p>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#4B5565]">
                <FileCheck2 className="h-4 w-4 text-[#7656D6]" aria-hidden="true" />
                <span>Submission Deadline</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-[#17243A]">
                {windows.submissionOpen ? "Accepting PPTX / PDF" : "Submissions closed"}
              </p>
              <p className="mt-1 text-xs text-[#4B5565]">
                Closes {formatIst(settings.submission_closes_at)}
              </p>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#4B5565]">
                <Users className="h-4 w-4 text-[#0F6E4A]" aria-hidden="true" />
                <span>Team & File Rules</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-[#17243A]">
                2–4 Members · 1 Girl Member
              </p>
              <p className="mt-1 text-xs text-[#4B5565]">
                .pptx or .pdf up to {formatBytes(settings.max_file_bytes)}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-[#17243A]">Challenge Domains</h2>
          <Link
            href="/domains"
            className="text-sm font-semibold text-[#4338CA] hover:underline"
          >
            View all domains
          </Link>
        </div>

        {!domains || domains.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F6F8FB] p-8 text-center">
            <p className="text-sm font-medium text-[#17243A]">
              Challenge domains have not been published yet.
            </p>
            <p className="mt-1 text-xs text-[#4B5565]">
              Check back soon or contact the event organisers.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {domains.map((domain) => (
              <Link
                key={domain.id}
                href={`/problem-statements?domain=${encodeURIComponent(domain.slug)}`}
                className="rounded-lg border border-[#E2E8F0] bg-white p-5 transition hover:border-[#4338CA]"
              >
                <h3 className="text-base font-bold text-[#17243A]">{domain.name}</h3>
                <p className="mt-2 text-sm text-[#4B5565] line-clamp-3">
                  {domain.description || "Explore published problem statements in this domain."}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="border-t border-[#E2E8F0] bg-[#F6F8FB]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0F6E4A]" aria-hidden="true" />
            <div className="text-sm text-[#4B5565]">
              <p className="font-semibold text-[#17243A]">Privacy & Submission Integrity</p>
              <p className="mt-1">
                Team rosters, member emails, eligibility flags, and uploaded slide decks are
                private to your team and event reviewers. Results are communicated directly to
                team leaders by the organisers.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
