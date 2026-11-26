import type { Metadata } from "next";
import { getNews } from "@/lib/data";
import { NewsFeed } from "@/components/dashboard/news-feed";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "뉴스" };

export default async function NewsPage() {
  const news = await getNews(50);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">뉴스</h1>
        <p className="mt-1 text-sm text-muted">
          구단 공식과 공신력 있는 기자 위주로 모아 한국어로 3줄 요약합니다. 같은 소식은 하나로 묶고, 신뢰도는 기사가 인용한 기자 기준입니다(공식·유력·루머). 전문은 원문 링크에서 확인하세요.
        </p>
      </div>
      <Card>
        <NewsFeed items={news} />
      </Card>
    </div>
  );
}
