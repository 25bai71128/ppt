import Link from "next/link";

export function SiteFooter({ eventName }: { eventName: string }) {
  return (
    <footer className="surface-dark mt-auto border-t border-[var(--border-subtle)] bg-[var(--ink-navy)] text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm md:flex-row md:items-center md:justify-between sm:px-6">
        <div className="min-w-0">
          <p className="font-display font-semibold text-white">{eventName}</p>
          <p className="mt-1 text-xs text-[#E2E8F0]">
            Chandigarh University × Indian Data Club · Server deadlines in{" "}
            <span className="font-mono">Asia/Kolkata (IST)</span>
          </p>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
          <Link
            href="/domains"
            className="whitespace-nowrap text-[#E2E8F0] underline underline-offset-4 hover:text-white"
          >
            Domains
          </Link>
          <Link
            href="/problem-statements"
            className="whitespace-nowrap text-[#E2E8F0] underline underline-offset-4 hover:text-white"
          >
            Problem Statements
          </Link>
          <Link
            href="/privacy"
            className="whitespace-nowrap text-[#E2E8F0] underline underline-offset-4 hover:text-white"
          >
            Privacy Notice
          </Link>
          <Link
            href="/terms"
            className="whitespace-nowrap text-[#E2E8F0] underline underline-offset-4 hover:text-white"
          >
            Terms & Eligibility
          </Link>
        </nav>
      </div>
    </footer>
  );
}
