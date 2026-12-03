import type { Metadata } from "next";
import { Anton, Barlow_Condensed, Black_Han_Sans } from "next/font/google";
// Pretendard: 글자 단위로 쪼갠 파일이라 화면에 나온 글자 묶음만 받는다
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import { Footer, Header } from "@/components/layout";
import { BottomNav } from "@/components/nav-links";
import { ScopeSync } from "@/components/scope";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { NAV, SITE } from "@/lib/site";
import "./globals.css";

// 디자인 키트: Anton(이탈리아어 큰 제목), Barlow Condensed(숫자·라벨), Pretendard(본문·한글 제목), 검은고딕(큰 제목 속 한글)
const anton = Anton({ variable: "--font-anton", weight: "400", subsets: ["latin"] });
const blackHan = Black_Han_Sans({ variable: "--font-black-han", weight: "400", subsets: ["latin"], preload: false });
const barlow = Barlow_Condensed({ variable: "--font-barlow", weight: ["500", "600", "700"], subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: SITE.name, template: `%s · ${SITE.name}` },
  description: SITE.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning className={`${anton.variable} ${blackHan.variable} ${barlow.variable} h-full antialiased`}>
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
