import Link from "next/link";
import Image from "next/image";
import chakravyuhLogo from "@/components/Chakravyuh27 logo .png";

export function SiteFooter({ eventName }: { eventName: string }) {
  return (
    <footer className="surface-dark mt-auto border-t border-[var(--border-subtle)] bg-[var(--ink-navy)] text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm md:flex-row md:items-center md:justify-between sm:px-6">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <Image
              src={chakravyuhLogo}
              alt=""
              width={chakravyuhLogo.width}
              height={chakravyuhLogo.height}
              sizes="128px"
              className="h-8 w-auto object-contain"
            />
            <p className="font-display font-semibold text-white">{eventName}</p>
          </div>
          <p className="mt-1 text-xs text-[#E2E8F0]">
            Hackathon registration &amp; submissions · Server deadlines in{" "}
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
