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
          <b className="text-good">공식</b> 구단 발표 · <b className="text-ink">유력</b> 믿을 만한 기자 · <b className="text-red-ink">루머</b> 확인 안 된 소식 · 같은 소식은 하나로 묶음
        </p>
      </div>
      <NewsFeed items={news} />
    </Container>
  );
}
