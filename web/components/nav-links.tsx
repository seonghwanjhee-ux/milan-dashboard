"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

type Items = readonly { href: string; label: string; short?: string }[];

const isActive = (pathname: string, href: string) => !!pathname && (href === "/" ? pathname === "/" : pathname.startsWith(href));

/**
 * 주 메뉴 (데스크톱 헤더). 휴대폰에서는 숨기고 아래 BottomNav를 쓴다.
 * 지금 주소를 읽어 현재 메뉴를 표시하는데, 주소는 동적 데이터라 Suspense 안에서 읽는다.
 */
export function NavLinks({ items }: { items: Items }) {
  return <Suspense fallback={<NavList items={items} pathname="" />}><ActiveNav items={items} /></Suspense>;
}

function ActiveNav({ items }: { items: Items }) {
  return <NavList items={items} pathname={usePathname()} />;
}

function NavList({ items, pathname }: { items: Items; pathname: string }) {
  return (
    <nav aria-label="주 메뉴" className="hidden flex-1 flex-wrap gap-1.5 font-label text-lg font-semibold sm:flex">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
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

/** 휴대폰 아래 탭바: 화면 위를 차지하지 않고, 엄지로 누르기 쉬운 높이(56px) */
export function BottomNav({ items }: { items: Items }) {
  return <Suspense fallback={<BottomList items={items} pathname="" />}><ActiveBottom items={items} /></Suspense>;
}

function ActiveBottom({ items }: { items: Items }) {
  return <BottomList items={items} pathname={usePathname()} />;
}

const ICONS: Record<string, React.ReactNode> = {
  "/": <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  "/players": <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.6 3-5.5 6-5.5s5.4 1.9 6 5.5" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.3c2.4.2 4 1.8 4.5 4.7" /></>,
  "/matches": <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></>,
  "/stats": <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  "/formation": <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M4 12h16" /><circle cx="12" cy="12" r="2.6" /></>,
  "/news": <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M7 9h10M7 12.5h10M7 16h6" /></>,
};

function BottomList({ items, pathname }: { items: Items; pathname: string }) {
  return (
    <nav aria-label="주 메뉴" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[#0b0b0b]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? "text-red-ink" : "text-muted"}`}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {ICONS[item.href]}
                </svg>
                {item.short ?? item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
