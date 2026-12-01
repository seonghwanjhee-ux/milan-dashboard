"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

type Items = readonly { href: string; label: string }[];

/**
 * 주 메뉴. 지금 주소를 읽어 현재 메뉴를 표시하는데, 주소는 동적 데이터라 Suspense 안에서 읽는다
 * (대기 중에는 현재 표시 없이 같은 메뉴를 그린다).
 */
export function NavLinks({ items }: { items: Items }) {
  return <Suspense fallback={<NavList items={items} pathname="" />}><ActiveNav items={items} /></Suspense>;
}

function ActiveNav({ items }: { items: Items }) {
  return <NavList items={items} pathname={usePathname()} />;
}

function NavList({ items, pathname }: { items: Items; pathname: string }) {
  return (
    <nav aria-label="주 메뉴" className="order-last flex w-full flex-wrap gap-1.5 font-label text-lg font-semibold sm:order-none sm:w-auto sm:flex-1">
      {items.map((item) => {
        const active = !!pathname && (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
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
