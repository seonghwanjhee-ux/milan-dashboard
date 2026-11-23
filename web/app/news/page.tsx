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
          해외 매체 기사를 한국어로 3줄 요약합니다. 신뢰도 라벨은 매체 기준(공식·유력·루머)이고, 전문은 원문 링크에서 확인하세요.
        </p>
      </div>
      <Card>
        <NewsFeed items={news} />
      </Card>
    </div>
  );
}
