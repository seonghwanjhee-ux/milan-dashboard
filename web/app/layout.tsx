import type { Metadata } from "next";
import { Anton, Barlow_Condensed, Black_Han_Sans, IBM_Plex_Sans_KR } from "next/font/google";
import { Footer, Header } from "@/components/layout";
import { BottomNav } from "@/components/nav-links";
import { ScopeSync } from "@/components/scope";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { NAV, SITE } from "@/lib/site";
import "./globals.css";

// 디자인 키트: Anton·검은고딕(제목), Barlow Condensed(숫자·라벨), IBM Plex Sans KR(본문)
const anton = Anton({ variable: "--font-anton", weight: "400", subsets: ["latin"] });
const blackHan = Black_Han_Sans({ variable: "--font-black-han", weight: "400", subsets: ["latin"], preload: false });
const barlow = Barlow_Condensed({ variable: "--font-barlow", weight: ["500", "600", "700"], subsets: ["latin"] });
const plexKr = IBM_Plex_Sans_KR({ variable: "--font-plex-kr", weight: ["400", "500", "700"], subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  title: { default: SITE.name, template: `%s · ${SITE.name}` },
  description: SITE.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning className={`${anton.variable} ${blackHan.variable} ${barlow.variable} ${plexKr.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans max-sm:pb-[calc(56px+env(safe-area-inset-bottom))]">
        {/* 저장된 기록 범위(세리에A/전 대회)를 그리기 전에 적용해 숫자가 깜빡이지 않게 */}
        <script dangerouslySetInnerHTML={{ __html: `try{var s=JSON.parse(localStorage.getItem("milanhub:scope"));if(s)document.documentElement.dataset.scope=s}catch(e){}` }} />
        <ScopeSync />
        <RefreshOnReturn />
        <div aria-hidden className="stripe-band" />
        <Header />
        <main className="w-full flex-1">{children}</main>
        <Footer />
        <BottomNav items={NAV} />
      </body>
    </html>
  );
}
