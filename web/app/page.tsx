import Link from "next/link";
import { getCurrentAbsences, getMatchOverview, getNews, getSeason, getSquad, getStandings } from "@/lib/data";
import { NewsFeed } from "@/components/dashboard/news-feed";
import { AbsenceList, ContractTimeline } from "@/components/dashboard/panels";
import { Coro, Hero } from "@/components/home/hero";
import { pickFeatured, StickerCard } from "@/components/home/rosa";
import { Tabellone } from "@/components/home/tabellone";
import { Container, SectionLabel } from "@/components/ui";

const more = "font-label text-[15px] font-semibold text-muted hover:text-ink";

export default async function HomePage() {
  const season = await getSeason();
  const [overview, standings, squad, absences, news] = await Promise.all([
    getMatchOverview(season), getStandings(season), getSquad(season), getCurrentAbsences(), getNews(30),
  ]);
  // 다음 경기 날짜까지 복귀하지 못하는 결장자. 복귀 예상일은 유럽 날짜라 KST가 아닌 UTC 날짜와 비교
  const kickoffDay = overview.next?.kickoff_at.slice(0, 10);
  const missing = absences.filter((a) => !a.until_on || !kickoffDay || a.until_on > kickoffDay).length;
  const featured = pickFeatured(squad);

  return (
    <>
      <Hero next={overview.next} missing={missing} recent={overview.recent} daysToNext={overview.daysToNext} />
      <Coro />
      <Container className="flex flex-col gap-14 pb-[72px] pt-12">
        <Tabellone standings={standings} overview={overview} />

        <section id="rosa" className="flex flex-col gap-[18px]">
          <SectionLabel title="LA ROSA" tone="red" sub="많이 뛴 선수와 지금 눈여겨볼 선수"
            action={<Link href="/players" className={more}>전체 스쿼드 →</Link>} />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-5">
            {featured.map((p, i) => <StickerCard key={p.id} p={p} index={i} season={season} />)}
          </div>
          <p className="text-[13px] text-faint">
            숫자는 이번 시즌 전 대회 합계예요. 카드 왼쪽 위 번호는 앨범 번호처럼 매긴 순서이고, 선수 사진·엠블럼은 초상권·상표권 때문에 비워 뒀어요.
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
