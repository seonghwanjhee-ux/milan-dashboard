import type { Metadata } from "next";
import { Geist, Noto_Sans_KR } from "next/font/google";
import { Footer, Header } from "@/components/layout";
import { SITE } from "@/lib/site";
import "./globals.css";

const noto = Noto_Sans_KR({ variable: "--font-noto-kr", weight: ["400", "500", "700"], subsets: ["latin"] });
const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: SITE.name, template: `%s · ${SITE.name}` },
  description: SITE.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${noto.variable} ${geist.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Header />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
