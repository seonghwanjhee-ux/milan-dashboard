import Link from "next/link";
import {
  getBackground, getCupStandings, getCurrentAbsences, getH2H, getLeaguePace, getLineups, getMatches, getMatchOverview, getNews,
  getOdds, getSeason, getSquad, getStandings, getTeams, getTodayKst,
} from "@/lib/data";
import { POSITION_ABBR } from "@/lib/labels";
import { playerStatus, splitAbsences } from "@/lib/status";
import { NewsFeed } from "@/components/dashboard/news-feed";
import { AbsenceList, ContractTimeline } from "@/components/dashboard/panels";
import { FavoritesStrip, type FavPlayer } from "@/components/favorites";
import { Formazione } from "@/components/home/formazione";
import { Coro, Hero } from "@/components/home/hero";
import { HomeSections } from "@/components/home/home-sections";
import { Prossime } from "@/components/home/prossime";
import { SquadAlbum } from "@/components/home/rosa";
import { Tabellone } from "@/components/home/tabellone";
import { Container, SectionLabel } from "@/components/ui";

const more = "font-label text-[15px] font-semibold text-muted hover:text-ink";

export default async function HomePage() {
  const season = await getSeason();
  const [overview, standings, squad, absences, news, lineups, teams, heroBg, matches, h2h, pace, el, today, odds] = await Promise.all([
    getMatchOverview(season), getStandings(season), getSquad(season), getCurrentAbsences(), getNews(30), getLineups(season),
    getTeams(), getBackground("hero"), getMatches(season), getH2H(), getLeaguePace(season), getCupStandings(season, "EL"), getTodayKst(), getOdds(),
  ]);
  const upcoming = matches.filter((m) => m.result == null && m.status !== "POSTPONED").slice(0, 4);
  // 다음 경기에 못 뛰는 결장자 (히어로 숫자와 부상·결장 목록이 같은 기준)
  const absent = splitAbsences(absences, overview.next?.kickoff_at);
  const missing = absent.out.length;
  // 다음 경기 예상 선발이 있으면 그것, 없으면 지난 경기 실제 선발
  const next = overview.next;
  const last = overview.recent.at(-1);
  const predicted = next ? lineups.find((l) => l.kind === "predicted" && l.match_id === next.id) : undefined;
  const actual = last ? lineups.find((l) => l.kind === "actual" && l.match_id === last.id) : undefined;
  const formazione = predicted && next ? { lineup: predicted, match: next } : actual && last ? { lineup: actual, match: last } : null;

  // 즐겨찾기 줄에 쓸 선수 요약 (어떤 선수를 고를지는 브라우저가 정한다)
  const favPlayers: FavPlayer[] = squad.map((p) => {
    const st = playerStatus(p);
    return {
      id: p.id, name: p.name_ko ?? p.name, shirt: p.shirt_number, photoUrl: p.photo?.url ?? null,
      pos: p.position ? POSITION_ABBR[p.position] ?? p.position : "—",
      goals: p.total?.goals ?? 0, assists: p.total?.assists ?? 0, minutes: p.total?.minutes ?? 0,
      status: st.detail ? `${st.label} · ${st.detail}` : st.label, statusTone: st.tone === "good" ? "good" : st.tone === "warn" ? "warn" : "bad",
    };
  });

  const sections = [
    formazione && { id: "formazione", label: "예상·지난 라인업", node: <Formazione lineup={formazione.lineup} match={formazione.match} /> },
    { id: "prossime", label: "다가오는 경기", node: <Prossime upcoming={upcoming} teams={teams} h2h={h2h} standings={standings} pace={pace} today={today} odds={odds} /> },
    { id: "tabellone", label: "전광판·순위", node: <Tabellone standings={standings} overview={overview} teams={teams} el={el} /> },
    {
      id: "rosa", label: "스쿼드 스티커 앨범", node: (
        <section id="rosa" className="flex flex-col gap-[18px]">
          <SectionLabel title="LA ROSA" tone="red" sub={`1군 ${squad.length}명 · 포지션별 스티커 앨범 · ☆로 즐겨찾기`}
            action={<Link href="/players" className={more}>기록 표로 보기 →</Link>} />
          <SquadAlbum squad={squad} season={season} />
          <p className="text-[13px] text-faint">숫자는 이번 시즌 전 대회 합계예요. 카드 왼쪽 위 번호는 앨범 번호처럼 매긴 순서예요.</p>
        </section>
      ),
    },
    {
      id: "assenze", label: "부상·계약", node: (
        <div className="grid gap-5 lg:grid-cols-2">
          <AbsenceList out={absent.out} back={absent.back} opponent={overview.next?.opponent_name ?? null} />
          <ContractTimeline players={squad} />
        </div>
      ),
    },
    {
      id: "notizie", label: "뉴스", node: (
        <section id="notizie" className="flex flex-col gap-[18px]">
          <SectionLabel title="NOTIZIE" sub="이탈리아 현지 뉴스, 한국어 3줄 요약"
            action={<Link href="/news" className={more}>전체 뉴스 →</Link>} />
          <NewsFeed items={news} limit={4} compact />
        </section>
      ),
    },
  ].filter((s): s is { id: string; label: string; node: React.JSX.Element } => !!s);

  return (
    <>
      <Hero next={overview.next} missing={missing} recent={overview.recent} daysToNext={overview.daysToNext} teams={teams} background={heroBg} />
      <Coro />
      <Container className="flex flex-col gap-14 pb-[72px] pt-12">
        <FavoritesStrip players={favPlayers} />
        <HomeSections sections={sections} />
      </Container>
    </>
  );
}
