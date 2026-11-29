"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ items }: { items: readonly { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="주 메뉴" className="order-last flex w-full flex-wrap gap-1.5 font-label text-lg font-semibold sm:order-none sm:w-auto sm:flex-1">
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
            className={`rounded px-3.5 py-2.5 leading-none transition-colors ${active ? "bg-red text-white" : "text-ink hover:bg-surface-2"}`}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
