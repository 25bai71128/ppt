export default function TermsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <article className="max-w-3xl rounded-lg border border-[var(--border-subtle)] bg-white p-6 sm:p-8">
        <header className="border-b border-[var(--border-subtle)] pb-5">
          <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)] sm:text-3xl">
            Terms & Eligibility Rules
          </h1>
          <p className="mt-2 text-sm text-[var(--muted-soft)]">
            Chandigarh University × Indian Data Club Hackathon Portal
          </p>
        </header>

        <ul className="mt-6 list-disc space-y-3 pl-5 text-sm leading-relaxed text-[var(--muted-soft)]">
          <li>
            Each team must consist of 2 to 4 members, including exactly one team
            leader and exactly one member declaring as a girl.
          </li>
          <li>
            Only the team leader creates a portal account (email verification
            required). One email address may belong to only one team.
          </li>
          <li>
            Each team selects one published problem statement. Problem statement
            selection is final once confirmed.
          </li>
          <li>
            Team rosters lock automatically once the team&apos;s first submission is
            confirmed.
          </li>
          <li>
            Submissions must be{" "}
            <code className="font-mono rounded border border-[var(--border-subtle)] bg-[var(--bg-soft)] px-1 py-0.5 text-xs text-[var(--ink-navy)]">
              .pptx
            </code>{" "}
            or{" "}
            <code className="font-mono rounded border border-[var(--border-subtle)] bg-[var(--bg-soft)] px-1 py-0.5 text-xs text-[var(--ink-navy)]">
              .pdf
            </code>{" "}
            files up to 25 MB, free of macros, scripts, external file links, or
            password protection.
          </li>
          <li>
            All deadlines are enforced strictly by the server clock in{" "}
            <strong className="font-mono font-semibold text-[var(--ink-navy)]">
              Asia/Kolkata (IST)
            </strong>
            .
          </li>
          <li>
            Review decisions (Selected / Rejected) are final and lock further
            deck replacements unless an organiser Super Admin override is granted.
          </li>
        </ul>
      </article>
    </div>
  );
}
