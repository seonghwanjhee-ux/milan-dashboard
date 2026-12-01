import type { Metadata } from "next";
import { getNews } from "@/lib/data";
import { NewsFeed } from "@/components/dashboard/news-feed";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "뉴스" };

export default async function NewsPage() {
  const news = await getNews(50);
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <h1 className="sr-only">뉴스</h1>
      <div className="flex flex-col gap-2.5">
        <SectionLabel title="NOTIZIE" ko="뉴스" sub="이탈리아 현지 뉴스, 한국어 3줄 요약" />
        <p className="text-sm text-muted">
          <b className="text-good">UFFICIALE</b> 공식 · <b className="text-ink">ATTENDIBILE</b> 유력 기자 · <b className="text-red-ink">VOCI DI MERCATO · INDISCREZIONE</b> 루머 · 같은 소식은 하나로 묶음
        </p>
      </div>
      <NewsFeed items={news} />
    </Container>
  );
}
