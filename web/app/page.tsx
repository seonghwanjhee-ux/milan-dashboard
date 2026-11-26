import Link from "next/link";
import { getCurrentAbsences, getMatchOverview, getNews, getSeason, getSquad, getStandings } from "@/lib/data";
import { KpiCards } from "@/components/dashboard/kpi";
import { NewsFeed } from "@/components/dashboard/news-feed";
import { NextMatchCard } from "@/components/dashboard/next-match";
import { AbsenceList, ContractTimeline } from "@/components/dashboard/panels";
import { SquadTable } from "@/components/dashboard/squad-table";
import { Card, Empty } from "@/components/ui";

export default async function DashboardPage() {
  const season = await getSeason();
  const [overview, standings, squad, absences, news] = await Promise.all([
    getMatchOverview(season), getStandings(season), getSquad(season), getCurrentAbsences(), getNews(30),
  ]);
  // 다음 경기 날짜까지 복귀하지 못하는 결장자. 복귀 예상일은 유럽 날짜라 KST가 아닌 UTC 날짜와 비교
  const kickoffDay = overview.next?.kickoff_at.slice(0, 10);
  const missing = absences.filter((a) => !a.until_on || !kickoffDay || a.until_on > kickoffDay).length;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">AC밀란 대시보드</h1>

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <NextMatchCard next={overview.next} recent={overview.recent} missingCount={missing} />
        <KpiCards standings={standings} overview={overview} />
      </div>

      <Card title={`스쿼드 현황 · ${season}-${String(season + 1).slice(2)}`}>
        <SquadTable players={squad} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="경기별 xG 득 vs 실" className="h-full">
          <Empty title="xG 데이터 점검 중">
            xG 소스인 Understat이 11월 초부터 사이트 점검 중입니다. 복구되면 시즌 전체 경기를 자동으로 채워 이 자리에 차트로 보여줍니다.
          </Empty>
        </Card>
        <AbsenceList absences={absences} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <ContractTimeline players={squad} />
        <Card title="뉴스" action={<Link href="/news" className="text-xs text-muted hover:text-ink">전체 보기 →</Link>} className="h-full">
          <NewsFeed items={news} limit={6} compact />
        </Card>
      </div>
    </div>
  );
}
