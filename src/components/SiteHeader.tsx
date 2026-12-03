import Link from "next/link";
import Image from "next/image";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/LogoutButton";
import chakravyuhLogo from "@/components/Chakravyuh27 logo .png";

export async function SiteHeader({ eventName }: { eventName: string }) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let hasAdminAccount = false;
  if (user) {
    const { data } = await supabase.rpc("has_admin_account");
    hasAdminAccount = Boolean(data);
  }

  return (
    <header className="border-b border-[var(--border-subtle)] bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="min-w-0">
          <Link
            href="/"
            className="inline-flex max-w-full items-center rounded-md bg-[var(--ink-navy)] px-2 py-1 hover:opacity-90"
          >
            <Image
              src={chakravyuhLogo}
              alt={eventName}
              width={chakravyuhLogo.width}
              height={chakravyuhLogo.height}
              sizes="160px"
              priority
              className="h-10 w-auto max-w-full object-contain"
            />
          </Link>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium"
        >
          <Link
            href="/domains"
            className="whitespace-nowrap text-[var(--ink-navy)] hover:text-[var(--indigo)]"
          >
            Domains
          </Link>
          <Link
            href="/problem-statements"
            className="whitespace-nowrap text-[var(--ink-navy)] hover:text-[var(--indigo)]"
          >
            Problem Statements
          </Link>
          {user ? (
            <>
              <Link
                href="/dashboard"
                className="whitespace-nowrap font-semibold text-[var(--indigo)] hover:underline"
              >
                Dashboard
              </Link>
              {hasAdminAccount && (
                <Link
                  href="/admin"
                  className="whitespace-nowrap rounded-md border border-[var(--idc-violet)] px-2.5 py-1 text-xs font-semibold text-[var(--idc-violet)] hover:bg-[var(--bg-soft)]"
                >
                  Admin
                </Link>
              )}
              <LogoutButton />
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="whitespace-nowrap text-[var(--ink-navy)] hover:text-[var(--indigo)]"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="whitespace-nowrap rounded-md bg-[var(--indigo)] px-3.5 py-1.5 text-sm font-semibold text-white hover:opacity-95"
              >
                Register
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
