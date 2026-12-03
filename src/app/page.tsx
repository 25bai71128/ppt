import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSettings, getWindowStates } from "@/lib/settings";
import { formatBytes, formatEventTime } from "@/lib/time";

export default async function HomePage() {
  const [settings, windows, supabase] = await Promise.all([
    getPublicSettings(),
    getWindowStates(),
    createServerSupabaseClient(),
  ]);

  const { data: domains, error: domainsError } = await supabase
    .from("domains")
    .select("id, name, slug, description")
    .eq("status", "published")
    .order("display_order", { ascending: true });

  const maxFileLabel = formatBytes(settings.max_file_bytes);

  const workflowSteps = [
    {
      step: "01",
      title: "Register team",
      detail:
        "Create a verified leader account and add 2 to 4 members, including 1 girl participant.",
    },
    {
      step: "02",
      title: "Select problem statement",
      detail:
        "Compare published challenge briefs and lock one statement on your dashboard. Selection is final.",
    },
    {
      step: "03",
      title: "Upload presentation deck",
      detail: `Submit a clean .pptx or .pdf file within ${maxFileLabel}. Confirmed uploads lock your team roster.`,
    },
    {
      step: "04",
      title: "Track review & result",
      detail:
        "Follow Submitted, Under Review, Selected, or Rejected status on your dashboard. Organisers notify team leaders directly.",
    },
  ];

  return (
    <div className="bg-[var(--bg-page)]">
      {/* Primary Portal Workspace & Deadline Ledger */}
      <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-soft)]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
            <div className="min-w-0 lg:col-span-7">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-soft)]">
                <span className="h-2 w-2 rounded-full bg-[var(--crimson)]" aria-hidden="true" />
                <span>HACKATHON PORTAL</span>
              </p>

              <h1 className="font-display mt-3 text-3xl font-bold tracking-tight text-[var(--ink-navy)] sm:text-4xl">
                {settings.event_name}
              </h1>

              <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--muted-soft)]">
                {settings.event_tagline}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--indigo)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95"
                >
                  <span>Open Team Dashboard</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/problem-statements"
                  className="inline-flex items-center rounded-md border border-[var(--border-strong)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-page)]"
                >
                  Browse Problem Statements
                </Link>
                <Link
                  href="/terms"
                  className="px-1 py-2 text-sm font-semibold text-[var(--indigo)] underline underline-offset-4"
                >
                  Rules & Eligibility
                </Link>
              </div>

              {/* Participant 4-Stage Flow */}
              <div className="mt-10 border-t border-[var(--border-subtle)] pt-6">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-soft)]">
                  Submission Workflow
                </h2>
                <ol className="mt-4 grid gap-4 sm:grid-cols-2">
                  {workflowSteps.map((item) => (
                    <li
                      key={item.step}
                      className="flex items-start gap-3 border-l-2 border-[var(--border-subtle)] pl-3"
                    >
                      <span className="font-mono text-xs font-bold text-[var(--crimson)]">
                        {item.step}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[var(--ink-navy)]">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--muted-soft)]">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Schedule & Submission Requirements Panel */}
            <aside
              aria-label="Event schedule and submission requirements"
              className="rounded-lg border border-[var(--border-subtle)] bg-white lg:col-span-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
                <h2 className="font-display text-sm font-bold text-[var(--ink-navy)]">
                  Schedule & Submission Rules
                </h2>
                <span className="font-mono text-xs font-medium text-[var(--muted-soft)]">
                  {settings.event_timezone}
                </span>
              </div>

              <dl className="divide-y divide-[var(--border-subtle)] px-5 text-sm">
                <div className="py-4">
                  <dt className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-soft)]">
                    <span>Registration Window</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold normal-case ${
                        windows.registrationOpen
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[var(--success)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-soft)] text-[var(--muted-soft)]"
                      }`}
                    >
                      {windows.registrationOpen ? "Open" : "Closed"}
                    </span>
                  </dt>
                  <dd className="mt-2 space-y-1 font-mono text-xs text-[var(--ink-navy)]">
                    <p>
                      Opens: {formatEventTime(settings.registration_opens_at, settings.event_timezone)}
                    </p>
                    <p>
                      Closes: {formatEventTime(settings.registration_closes_at, settings.event_timezone)}
                    </p>
                  </dd>
                </div>

                <div className="py-4">
                  <dt className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-soft)]">
                    <span>PPT / PDF Submission</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold normal-case ${
                        windows.submissionOpen
                          ? "border-[#C7D2FE] bg-[#EEF2FF] text-[var(--indigo)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-soft)] text-[var(--muted-soft)]"
                      }`}
                    >
                      {windows.submissionOpen ? "Accepting files" : "Closed"}
                    </span>
                  </dt>
                  <dd className="mt-2 font-mono text-xs text-[var(--ink-navy)]">
                    Deadline:{" "}
                    {formatEventTime(settings.submission_closes_at, settings.event_timezone)}
                  </dd>
                </div>

                <div className="py-4">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-soft)]">
                    Team Eligibility
                  </dt>
                  <dd className="mt-1.5 text-sm font-medium text-[var(--ink-navy)]">
                    2–4 members · 1 team leader · 1 girl member
                  </dd>
                  <dd className="mt-1 text-xs text-[var(--muted-soft)]">
                    Leader account only; each email address maps to one team.
                  </dd>
                </div>

                <div className="py-4">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-soft)]">
                    Deck File Specification
                  </dt>
                  <dd className="mt-1.5 text-sm font-medium text-[var(--ink-navy)]">
                    <span className="font-mono">.pptx</span> or{" "}
                    <span className="font-mono">.pdf</span> · Max{" "}
                    <span className="font-mono">{maxFileLabel}</span>
                  </dd>
                  <dd className="mt-1 text-xs text-[var(--muted-soft)]">
                    Unencrypted, macro-free, and free of external file links.
                  </dd>
                </div>
              </dl>
            </aside>
          </div>
        </div>
      </section>

      {/* Published Challenge Domains Index */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--ink-navy)]">
              Challenge Domains
            </h2>
            <p className="mt-1 text-sm text-[var(--muted-soft)]">
              Published problem areas currently open for team selection.
            </p>
          </div>
          <Link
            href="/domains"
            className="text-sm font-semibold text-[var(--indigo)] hover:underline"
          >
            View all domains →
          </Link>
        </div>

        {domainsError ? (
          <AlertBanner variant="error" className="mt-6">
            Unable to load challenge domains right now. Please refresh in a moment.
          </AlertBanner>
        ) : !domains || domains.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-8 text-center">
            <p className="text-sm font-semibold text-[var(--ink-navy)]">
              Challenge domains have not been published yet.
            </p>
            <p className="mt-1 text-xs text-[var(--muted-soft)]">
              Organisers publish tracks before team selection opens. Review the{" "}
              <Link href="/terms" className="font-semibold text-[var(--indigo)] underline">
                Terms & Eligibility Rules
              </Link>{" "}
              or sign in to your dashboard to prepare your team registration.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-px overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--border-subtle)] md:grid-cols-2">
            {domains.map((domain, index) => (
              <Link
                key={domain.id}
                href={`/problem-statements?domain=${encodeURIComponent(domain.slug)}`}
                className="group flex flex-col justify-between bg-white p-5 transition hover:bg-[var(--bg-soft)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--muted-soft)]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-xs font-semibold text-[var(--indigo)] group-hover:underline">
                      View briefs →
                    </span>
                  </div>
                  <h3 className="font-display mt-2 text-base font-bold text-[var(--ink-navy)]">
                    {domain.name}
                  </h3>
                  <p className="mt-1.5 text-sm text-[var(--muted-soft)] line-clamp-2">
                    {domain.description || "Inspect published problem statements in this track."}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Privacy & Verification Notice Strip */}
      <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-soft)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]"
              aria-hidden="true"
            />
            <div className="text-sm text-[var(--muted-soft)]">
              <p className="font-semibold text-[var(--ink-navy)]">
                Private Team Rosters & Authenticated File Storage
              </p>
              <p className="mt-1">
                Team rosters, member email addresses, eligibility checks, and uploaded presentation
                files stay private to your team and verified event reviewers.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-4 text-xs font-semibold">
            <Link
              href="/privacy"
              className="text-[var(--indigo)] underline underline-offset-4"
            >
              Privacy Notice
            </Link>
            <Link
              href="/terms"
              className="text-[var(--indigo)] underline underline-offset-4"
            >
              Terms & Eligibility
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
