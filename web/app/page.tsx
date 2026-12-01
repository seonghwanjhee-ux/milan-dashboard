import Link from "next/link";
import {
  getBackground, getCupStandings, getCurrentAbsences, getH2H, getLeaguePace, getLineups, getMatchDetail, getMatches, getMatchOverview, getNews,
  getOdds, getSeason, getSeasonEvents, getSeasonPlayerMatches, getSquad, getStandings, getTeams, getTodayKst,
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
import { Numeri } from "@/components/home/numeri";
import { insights } from "@/lib/metrics";
import { Risultato } from "@/components/home/risultato";
import { SquadAlbum } from "@/components/home/rosa";
import { ScopeToggle } from "@/components/scope";
import { Tabellone } from "@/components/home/tabellone";
import { Container, SectionLabel } from "@/components/ui";

const more = "font-label text-[15px] font-semibold text-muted hover:text-ink";

export default async function HomePage() {
  const season = await getSeason();
  const [overview, standings, squad, absences, news, lineups, teams, heroBg, matches, h2h, pace, el, today, odds, events, pms] = await Promise.all([
    getMatchOverview(season), getStandings(season), getSquad(season), getCurrentAbsences(), getNews(30), getLineups(season),
    getTeams(), getBackground("hero"), getMatches(season), getH2H(), getLeaguePace(season), getCupStandings(season, "EL"), getTodayKst(), getOdds(),
    getSeasonEvents(season), getSeasonPlayerMatches(season),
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
      sa: { goals: p.statsByComp.SA?.goals ?? 0, assists: p.statsByComp.SA?.assists ?? 0, minutes: p.statsByComp.SA?.minutes ?? 0 },
      status: st.detail ? `${st.label} · ${st.detail}` : st.label, statusTone: st.tone === "good" ? "good" : st.tone === "warn" ? "warn" : "bad",
    };
  });

  // 경기 끝나고 24시간: 결과·리뷰를 맨 위에
  const phase = overview.phase;
  const reviewDetail = phase.kind === "post" && last ? await getMatchDetail(last.id) : null;

  const sections = [
    reviewDetail && last && { id: "risultato", label: "경기 결과 (경기 후 24시간)", pinned: true, node: <Risultato match={last} stats={reviewDetail.stats} teams={teams} /> },
    { id: "numeri", label: "오늘의 기록·카운트다운", node: <Numeri insights={insights(matches, events, pms, squad, lineups)} squad={squad} today={today} /> },
    formazione && { id: "formazione", label: "예상·지난 라인업", node: <Formazione lineup={formazione.lineup} match={formazione.match} /> },
    { id: "prossime", label: "다가오는 경기", node: <Prossime upcoming={upcoming} teams={teams} h2h={h2h} standings={standings} pace={pace} today={today} odds={odds} /> },
    { id: "tabellone", label: "전광판·순위", node: <Tabellone standings={standings} overview={overview} teams={teams} el={el} /> },
    {
      id: "rosa", label: "스쿼드 스티커 앨범", node: (
        <section id="rosa" className="flex flex-col gap-[18px]">
          <SectionLabel title="LA ROSA" ko="스쿼드" tone="red" scope={<ScopeToggle />} sub={`1군 ${squad.length}명 · 포지션별 스티커 앨범 · ☆로 즐겨찾기`}
            action={<Link href="/players" className={more}>기록 표로 보기 →</Link>} />
          <SquadAlbum squad={squad} season={season} />
          <p className="text-[13px] text-faint">숫자는 위 토글에 따라 이번 시즌 세리에A 또는 전 대회 기록이에요. 카드 왼쪽 위 번호는 앨범 번호처럼 매긴 순서예요.</p>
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
          <SectionLabel title="NOTIZIE" ko="뉴스" sub="이탈리아 현지 뉴스, 한국어 3줄 요약"
            action={<Link href="/news" className={more}>전체 뉴스 →</Link>} />
          <NewsFeed items={news} limit={4} compact />
        </section>
      ),
    },
  ].filter((s): s is { id: string; label: string; node: React.JSX.Element; pinned?: boolean } => !!s);

  // 기본 순서 (화면 구성에서 직접 바꾼 순서가 있으면 그게 우선)
  //  킥오프 48시간 전·경기 당일: 다음 경기 프리뷰(예상 라인업·결장·상대 전적·승부 예측)가 위로
  //  경기 끝나고 24시간: 경기 결과 → 뉴스 → 다음 경기
  //  평소: 뉴스·부상 소식이 위로
  const ORDER: Record<string, string[]> = {
    pre: ["formazione", "prossime", "assenze", "numeri", "notizie", "tabellone", "rosa"],
    today: ["formazione", "prossime", "assenze", "numeri", "notizie", "tabellone", "rosa"],
    post: ["risultato", "numeri", "notizie", "tabellone", "prossime", "formazione", "assenze", "rosa"],
    normal: ["notizie", "numeri", "assenze", "prossime", "formazione", "tabellone", "rosa"],
    mercato: ["notizie", "numeri", "assenze", "prossime", "formazione", "tabellone", "rosa"],
  };
  const rank = (id: string) => { const i = ORDER[phase.kind].indexOf(id); return i < 0 ? 99 : i; };
  const ordered = [...sections].sort((a, b) => rank(a.id) - rank(b.id));

  return (
    <>
      <Hero next={overview.next} missing={missing} recent={overview.recent} daysToNext={overview.daysToNext} teams={teams} background={heroBg} phase={phase} />
      <Coro />
      <Container className="flex flex-col gap-14 pb-[72px] pt-12">
        <FavoritesStrip players={favPlayers} />
        <HomeSections sections={ordered} />
      </Container>
    </>
  );
}
