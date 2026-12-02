export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <article className="max-w-3xl rounded-lg border border-[var(--border-subtle)] bg-white p-6 sm:p-8">
        <header className="border-b border-[var(--border-subtle)] pb-5">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)] sm:text-3xl">
            Privacy Notice
          </h1>
          <p className="mt-2 text-sm text-[var(--muted-soft)]">
            Chandigarh University × Indian Data Club Hackathon Portal
          </p>
        </header>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-[var(--ink-navy)]">
          <section>
            <h2 className="font-display text-base font-bold text-[var(--ink-navy)]">
              1. What Information We Collect
            </h2>
            <p className="mt-1.5 text-[var(--muted-soft)]">
              We collect only the minimum details needed to run the hackathon:
              team leader account email, member full names and email addresses,
              optional institutional affiliation, a yes/no eligibility declaration
              per team member (confirming one girl participant per team), and your
              submitted PDF or PPTX presentation files. We do not collect photos,
              phone numbers, or government ID numbers.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-bold text-[var(--ink-navy)]">
              2. Purpose & Lawful Basis
            </h2>
            <p className="mt-1.5 text-[var(--muted-soft)]">
              Information is used strictly for team registration, eligibility
              verification, judging of submissions, and manual result
              communication by event organisers. Team leaders must confirm that
              each listed member consented to sharing their details and made
              their own eligibility declaration.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-bold text-[var(--ink-navy)]">
              3. Access & Eligibility Confidentiality
            </h2>
            <p className="mt-1.5 text-[var(--muted-soft)]">
              Participant data is never published on public pages. Eligibility
              declarations are stored in an isolated table used only by automated
              database validation checks and are never shown in admin tables,
              exports, or audit logs.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-bold text-[var(--ink-navy)]">
              4. Retention & Erasure
            </h2>
            <p className="mt-1.5 text-[var(--muted-soft)]">
              Proposed retention schedule: eligibility flags are purged 30 days
              after results; submission files and team rosters are purged 180 days
              after results; PII-free audit logs are retained for 1 year. Verified
              requests for correction or erasure can be submitted to the event
              organisers.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-bold text-[var(--ink-navy)]">
              5. Age Requirement
            </h2>
            <p className="mt-1.5 text-[var(--muted-soft)]">
              Participants must be 18 years of age or older unless explicit
              guardian consent has been approved by the organisers prior to launch.
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
