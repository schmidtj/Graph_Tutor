"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/graph", label: "Knowledge graph" },
  { href: "/review", label: "Review" },
  { href: "/settings", label: "Settings" },
] as const;

function current(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav() {
  const pathname = usePathname();
  return (
    <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:gap-x-6">
      <Link href="/" className="font-semibold">
        Graph Tutor
      </Link>
      {NAV.map((item) => {
        const active = current(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={active ? "text-sm font-medium text-foreground" : "text-sm text-muted-foreground"}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
