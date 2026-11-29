import type { Metadata } from "next";
import { Anton, Barlow_Condensed, Black_Han_Sans, IBM_Plex_Sans_KR } from "next/font/google";
import { Footer, Header } from "@/components/layout";
import { SITE } from "@/lib/site";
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
    <html lang="ko" className={`${anton.variable} ${blackHan.variable} ${barlow.variable} ${plexKr.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <div aria-hidden className="stripe-band" />
        <Header />
        <main className="w-full flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
