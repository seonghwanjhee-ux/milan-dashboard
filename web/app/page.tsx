import Link from "next/link";
import { getBackground, getCurrentAbsences, getLineups, getMatchOverview, getNews, getSeason, getSquad, getStandings, getTeams } from "@/lib/data";
import { NewsFeed } from "@/components/dashboard/news-feed";
import { AbsenceList, ContractTimeline } from "@/components/dashboard/panels";
import { Formazione } from "@/components/home/formazione";
import { Coro, Hero } from "@/components/home/hero";
import { SquadAlbum } from "@/components/home/rosa";
import { Tabellone } from "@/components/home/tabellone";
import { Container, SectionLabel } from "@/components/ui";

const more = "font-label text-[15px] font-semibold text-muted hover:text-ink";

export default async function HomePage() {
  const season = await getSeason();
  const [overview, standings, squad, absences, news, lineups, teams, heroBg] = await Promise.all([
    getMatchOverview(season), getStandings(season), getSquad(season), getCurrentAbsences(), getNews(30), getLineups(season),
    getTeams(), getBackground("hero"),
  ]);
  // 다음 경기 날짜까지 복귀하지 못하는 결장자. 복귀 예상일은 유럽 날짜라 KST가 아닌 UTC 날짜와 비교
  const kickoffDay = overview.next?.kickoff_at.slice(0, 10);
  const missing = absences.filter((a) => !a.until_on || !kickoffDay || a.until_on > kickoffDay).length;
  // 다음 경기 예상 선발이 있으면 그것, 없으면 지난 경기 실제 선발
  const next = overview.next;
  const last = overview.recent.at(-1);
  const predicted = next ? lineups.find((l) => l.kind === "predicted" && l.match_id === next.id) : undefined;
  const actual = last ? lineups.find((l) => l.kind === "actual" && l.match_id === last.id) : undefined;
  const formazione = predicted && next ? { lineup: predicted, match: next } : actual && last ? { lineup: actual, match: last } : null;

  return (
    <>
      <Hero next={overview.next} missing={missing} recent={overview.recent} daysToNext={overview.daysToNext} teams={teams} background={heroBg} />
      <Coro />
      <Container className="flex flex-col gap-14 pb-[72px] pt-12">
        {formazione && <Formazione lineup={formazione.lineup} match={formazione.match} />}

        <Tabellone standings={standings} overview={overview} />

        <section id="rosa" className="flex flex-col gap-[18px]">
          <SectionLabel title="LA ROSA" tone="red" sub={`1군 ${squad.length}명 · 포지션별 스티커 앨범`}
            action={<Link href="/players" className={more}>기록 표로 보기 →</Link>} />
          <SquadAlbum squad={squad} season={season} />
          <p className="text-[13px] text-faint">
            숫자는 이번 시즌 전 대회 합계예요. 카드 왼쪽 위 번호는 앨범 번호처럼 매긴 순서예요.
          </p>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <AbsenceList absences={absences} />
          <ContractTimeline players={squad} />
        </div>

        <section id="notizie" className="flex flex-col gap-[18px]">
          <SectionLabel title="NOTIZIE" sub="이탈리아 현지 뉴스, 한국어 3줄 요약"
            action={<Link href="/news" className={more}>전체 뉴스 →</Link>} />
          <NewsFeed items={news} limit={4} compact />
        </section>
      </Container>
    </>
  );
}
