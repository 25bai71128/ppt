import Link from "next/link";

export function AdminNav({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const links = [
    { href: "/admin", label: "Overview" },
    { href: "/admin/submissions", label: "Submissions" },
    { href: "/admin/domains", label: "Domains" },
    { href: "/admin/problem-statements", label: "Problem Statements" },
    { href: "/admin/export", label: "Export CSV" },
    { href: "/admin/settings", label: "Settings" },
    { href: "/admin/audit", label: "Audit Logs" },
    ...(isSuperAdmin ? [{ href: "/admin/admins", label: "Admins" }] : []),
  ];

  return (
    <div className="border-b border-[#E2E8F0] bg-[#F6F8FB]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 sm:px-6">
        <span className="mr-2 rounded bg-[#17243A] px-2 py-0.5 text-xs font-bold text-white">
          {isSuperAdmin ? "SUPER ADMIN" : "ADMIN"}
        </span>
        {links.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-md px-3 py-1.5 text-xs font-semibold text-[#17243A] hover:bg-white hover:text-[#4338CA]"
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
