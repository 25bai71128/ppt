export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-[#17243A] sm:text-3xl">
          Terms & Eligibility Rules
        </h1>

        <ul className="mt-6 list-disc space-y-3 pl-5 text-sm leading-relaxed text-[#4B5565]">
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
            Submissions must be <code>.pptx</code> or <code>.pdf</code> files up
            to 25 MB, free of macros, scripts, external file links, or password
            protection.
          </li>
          <li>
            All deadlines are enforced strictly by the server clock in{" "}
            <strong>Asia/Kolkata (IST)</strong>.
          </li>
          <li>
            Review decisions (Selected / Rejected) are final and lock further
            deck replacements unless an organiser Super Admin override is granted.
          </li>
        </ul>
      </div>
    </div>
  );
}
