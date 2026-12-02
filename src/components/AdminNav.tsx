"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const pathname = usePathname();

  const links = [
    { href: "/admin", label: "Overview", exact: true },
    { href: "/admin/submissions", label: "Submissions", exact: false },
    { href: "/admin/domains", label: "Domains", exact: false },
    { href: "/admin/problem-statements", label: "Problem Statements", exact: false },
    { href: "/admin/export", label: "Export CSV", exact: false },
    { href: "/admin/settings", label: "Settings", exact: false },
    { href: "/admin/audit", label: "Audit Logs", exact: false },
    ...(isSuperAdmin
      ? [{ href: "/admin/admins", label: "Admins", exact: false }]
      : []),
  ];

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-soft)]">
      <nav
        aria-label="Admin navigation"
        className="mx-auto flex max-w-6xl flex-wrap items-center gap-1.5 px-4 py-3 sm:px-6"
      >
        <span className="mr-2 rounded bg-[var(--ink-navy)] px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
          {isSuperAdmin ? "Super Admin" : "Admin"}
        </span>
        {links.map((item) => {
          const isCurrent = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                isCurrent
                  ? "bg-white text-[var(--indigo)] ring-1 ring-[var(--border-subtle)]"
                  : "text-[var(--ink-navy)] hover:bg-white hover:text-[var(--indigo)]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
