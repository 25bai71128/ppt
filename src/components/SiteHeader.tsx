import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/LogoutButton";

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
    <header className="border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-[#17243A] hover:opacity-90"
          >
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#17243A] px-2.5 py-1 text-xs font-bold tracking-wide text-white">
              <span>CHANDIGARH UNIVERSITY</span>
              <span className="text-[#7656D6]" aria-hidden="true">×</span>
              <span>INDIAN DATA CLUB</span>
            </span>
            <span className="hidden text-sm font-semibold text-[#17243A] sm:inline">
              {eventName}
            </span>
          </Link>
        </div>

        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-4 text-sm font-medium">
          <Link href="/domains" className="text-[#17243A] hover:text-[#4338CA]">
            Domains
          </Link>
          <Link
            href="/problem-statements"
            className="text-[#17243A] hover:text-[#4338CA]"
          >
            Problem Statements
          </Link>
          {user ? (
            <>
              <Link
                href="/dashboard"
                className="text-[#4338CA] font-semibold hover:underline"
              >
                Dashboard
              </Link>
              {hasAdminAccount && (
                <Link
                  href="/admin"
                  className="rounded-md border border-[#7656D6] px-2.5 py-1 text-xs font-semibold text-[#7656D6] hover:bg-[#F6F8FB]"
                >
                  Admin
                </Link>
              )}
              <LogoutButton />
            </>
          ) : (
            <>
              <Link href="/login" className="text-[#17243A] hover:text-[#4338CA]">
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-[#4338CA] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[#3730A3]"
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
