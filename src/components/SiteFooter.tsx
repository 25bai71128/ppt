import Link from "next/link";

export function SiteFooter({ eventName }: { eventName: string }) {
  return (
    <footer className="mt-auto border-t border-[#E2E8F0] bg-[#17243A] text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-semibold">{eventName}</p>
          <p className="mt-1 text-xs text-[#CBD5E1]">
            Chandigarh University × Indian Data Club · Deadlines shown in Asia/Kolkata (IST)
          </p>
        </div>
        <div className="flex flex-wrap gap-5 text-xs">
          <Link href="/domains" className="text-[#E2E8F0] hover:text-white underline">
            Domains
          </Link>
          <Link
            href="/problem-statements"
            className="text-[#E2E8F0] hover:text-white underline"
          >
            Problem Statements
          </Link>
          <Link href="/privacy" className="text-[#E2E8F0] hover:text-white underline">
            Privacy Notice
          </Link>
          <Link href="/terms" className="text-[#E2E8F0] hover:text-white underline">
            Terms & Eligibility
          </Link>
        </div>
      </div>
    </footer>
  );
}
