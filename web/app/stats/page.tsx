import type { Metadata } from "next";
import Link from "next/link";
import { getLeaguePace, getLineups, getMatches, getMatchOverview, getScorers, getSeasonEvents, getSeasonPlayerMatches, getMediaRatings, getSeason, getSquad, getStandings, getTeams, MILAN_FD_ID, type Scorer, type SeasonStats, type SquadPlayer, type Team } from "@/lib/data";
import { num, plainDate } from "@/lib/format";
import { TeamCrest } from "@/components/brand";
import { PaceChart } from "@/components/charts/pace-chart";
import { ScopeToggle } from "@/components/scope";
import { ScopeChip } from "@/components/scope-chip";
import { XgPanel } from "@/components/home/tabellone";
import { TeamMetrics } from "@/components/metrics/team";
import { AgeMinutesScatter, PlayerImpactTable, SalaryValue } from "@/components/metrics/player";
import { MediaRatingRank } from "@/components/match/media-ratings";
import { Card, Container, Empty, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "통계" };

const MIN_MINUTES = 270; // 90분당 지표는 3경기 분량 이상 뛴 선수만

export default async function StatsPage() {
  const season = await getSeason();
  const [scorers, standings, pace, teams, squad, matches, overview, events, pms, lineups, lastPace] = await Promise.all([
    getScorers(season), getStandings(season), getLeaguePace(season), getTeams(), getSquad(season), getMatches(season), getMatchOverview(season),
    getSeasonEvents(season), getSeasonPlayerMatches(season), getLineups(season), getLeaguePace(season - 1),
  ]);
  const media = await getMediaRatings(season);
  const nameOf = Object.fromEntries(squad.map((p) => [p.id, p.name_ko ?? p.name])) as Record<number, string>;

  // 리그 득점·도움·공격포인트 순위 (football-data 상위 50명 기준)
  const rows = scorers.rows.map((s) => ({ ...s, assists: s.assists ?? 0, ga: s.goals + (s.assists ?? 0) }));
  const by = (key: "goals" | "assists" | "ga") => [...rows].sort((a, b) => b[key] - a[key] || (a.played ?? 99) - (b.played ?? 99));

  // 승점·득점 페이스: 밀란 vs 현재 1위 vs 현재 4위(챔스 마지노선)
  const leader = standings.table[0];
  const fourth = standings.table.find((r) => r.position === 4);
  const milanPace = pace[MILAN_FD_ID] ?? [];
  const series = [
    { name: "밀란", color: "var(--red)", points: milanPace.map((r) => ({ x: r.matchday, y: r.points })) },
    ...(leader && leader.team_fd_id !== MILAN_FD_ID ? [{ name: `${leader.team_name} (1위)`, color: "#3987e5", points: (pace[leader.team_fd_id] ?? []).map((r) => ({ x: r.matchday, y: r.points })) }] : []),
    ...(fourth && fourth.team_fd_id !== MILAN_FD_ID ? [{ name: `${fourth.team_name} (4위)`, color: "#8a8a8a", dashed: true, points: (pace[fourth.team_fd_id] ?? []).map((r) => ({ x: r.matchday, y: r.points })) }] : []),
  ];
  const goals = [
    { name: "득점", color: "var(--red)", points: milanPace.map((r) => ({ x: r.matchday, y: r.gf })) },
    { name: "실점", color: "#e8e8e8", points: milanPace.map((r) => ({ x: r.matchday, y: r.ga })) },
  ];

  // 팀 안 순위: 세리에A만 / 전 대회 두 벌을 만들어 두고 토글로 하나만 보인다
  const finished = matches.filter((m) => m.result != null);
  const squadRanks = (pick: (p: SquadPlayer) => SeasonStats | null | undefined, played: number) => {
    const withStats = squad.map((p) => ({ p, s: pick(p) })).filter((x): x is { p: SquadPlayer; s: SeasonStats } => !!x.s && x.s.minutes > 0);
    const reds = (s: SeasonStats) => s.red_cards + s.second_yellow_cards;
    return {
      played,
      per90: withStats.filter((x) => x.s.minutes >= MIN_MINUTES)
        .map((x) => ({ ...x, v: ((x.s.goals + x.s.assists) / x.s.minutes) * 90 })).sort((a, b) => b.v - a.v).slice(0, 8),
      minutes: [...withStats].sort((a, b) => b.s.minutes - a.s.minutes).slice(0, 8),
      cards: withStats.filter((x) => x.s.yellow_cards + reds(x.s) > 0)
        .sort((a, b) => reds(b.s) - reds(a.s) || b.s.yellow_cards - a.s.yellow_cards).slice(0, 8),
    };
  };
  const byScope = {
    SA: squadRanks((p) => p.statsByComp.SA, finished.filter((m) => m.competition_code === "SA").length),
    ALL: squadRanks((p) => p.total, finished.length),
  };

  return (
    <Container className="flex flex-col gap-10 pb-[72px] pt-10">
      <h1 className="sr-only">통계</h1>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="CLASSIFICHE" ko="개인 순위" tone="red" scope={<ScopeChip fixed="SA" />} sub={scorers.snapshotDate ? `${plainDate(scorers.snapshotDate, false)} 기준` : undefined} />
        {rows.length === 0 ? <Empty title="순위 데이터가 아직 없어요" /> : (
          <div className="grid gap-4 lg:grid-cols-3">
            <RankList title="득점" rows={by("goals")} value={(r) => r.goals} sub={(r) => (r.penalties ? `PK ${r.penalties}` : "")} teams={teams} />
            <RankList title="도움" rows={by("assists")} value={(r) => r.assists} teams={teams} />
            <RankList title="공격포인트 (골+도움)" rows={by("ga")} value={(r) => r.ga} sub={(r) => `${r.goals}골 ${r.assists}도움`} teams={teams} />
          </div>
        )}
        <p className="text-xs text-muted">출처 football-data.org · 리그 득점 상위 50명 · 도움 기록 없으면 0</p>
      </section>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="ANDAMENTO" ko="시즌 흐름" scope={<ScopeChip fixed="SA" />} sub="라운드별 누적 · 연기된 경기는 원래 라운드에 넣어 계산" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="승점 페이스">{milanPace.length ? <PaceChart series={series} unit="점" /> : <Empty title="경기 결과가 아직 없어요" />}</Card>
          <Card title="밀란 득점·실점 페이스">{milanPace.length ? <PaceChart series={goals} unit="골" /> : <Empty title="경기 결과가 아직 없어요" />}</Card>
        </div>
        <XgPanel overview={overview} />
      </section>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="IN NUMERI" ko="팀 지표" tone="red" scope={<ScopeToggle />} sub="결과·득점 시간·라인업으로 계산" />
        <TeamMetrics matches={matches} events={events} lineups={lineups} table={standings.table}
          pace={pace[MILAN_FD_ID] ?? []} lastPace={lastPace[MILAN_FD_ID] ?? []} />
      </section>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="LA SQUADRA" ko="밀란 안 순위" tone="red" scope={<ScopeToggle />}
          sub={`세리에A ${byScope.SA.played}경기 · 전 대회 ${byScope.ALL.played}경기 기준`}
          action={<Link href="/players" className="font-label text-[15px] font-semibold text-muted hover:text-ink">전체 기록 →</Link>} />
        {(["SA", "ALL"] as const).map((scope) => {
          const r = byScope[scope];
          const chip = <ScopeChip fixed={scope} />;
          return (
            <div key={scope} className={`grid gap-4 lg:grid-cols-3 ${scope === "SA" ? "scope-sa" : "scope-all"}`}>
              <SquadList title="90분당 공격포인트" scope={chip} note={`${MIN_MINUTES}분 이상 뛴 선수`} items={r.per90.map(({ p, s, v }) => ({ p, value: v.toFixed(2), sub: `${s.goals}골 ${s.assists}도움 · ${num(s.minutes)}′` }))} />
              <SquadList title="출전시간" scope={chip} note={`팀 전체 ${num(r.played * 90)}분 중`} items={r.minutes.map(({ p, s }) => ({ p, value: `${num(s.minutes)}′`, sub: `${Math.round((s.minutes / Math.max(1, r.played * 90)) * 100)}% · ${s.appearances}경기` }))} />
              <SquadList title="카드" scope={chip} note="퇴장 많은 순 → 경고 많은 순" items={r.cards.map(({ p, s }) => ({ p, value: <CardCount yellow={s.yellow_cards} red={s.red_cards + s.second_yellow_cards} />, sub: "" }))} />
            </div>
          );
        })}
      </section>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="GIOCATORI" ko="선수 지표" scope={<ScopeToggle />} sub="출전 시 팀 성적 · 나이와 출전시간 · 연봉 대비" />
        <PlayerImpactTable squad={squad} matches={matches} pms={pms} events={events} />
        <Card title="언론 평점 순위" scope={<ScopeToggle />} action={<span className="text-xs text-muted">시즌 평균 · 3경기 이상</span>}>
          {(["SA", "ALL"] as const).map((sc) => (
            <div key={sc} className={sc === "SA" ? "scope-sa" : "scope-all"}>
              <MediaRatingRank ratings={media} names={nameOf}
                matchIds={new Set(matches.filter((m) => sc === "ALL" || m.competition_code === "SA").map((m) => m.id))} />
            </div>
          ))}
          <p className="mt-2 text-xs text-muted">가제타·코리에레 델로 스포르트·투토스포르트 등 기사 속 평점의 경기별 평균</p>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <AgeMinutesScatter squad={squad} />
          <SalaryValue squad={squad} />
        </div>
      </section>
    </Container>
  );
}

type RankRow = Scorer & { assists: number; ga: number };

function RankList({ title, rows, value, sub, teams }: {
  title: string; rows: RankRow[]; value: (r: RankRow) => number; sub?: (r: RankRow) => string; teams: Record<number, Team>;
}) {
  const top = rows.slice(0, 10);
  // 10위 밖 밀란 선수도 아래에 이어서 보여준다
  const milanBelow = rows.slice(10).filter((r) => r.team_fd_id === MILAN_FD_ID && value(r) > 0);
  const rankOf = (r: RankRow) => rows.filter((x) => value(x) > value(r)).length + 1; // 같은 값은 같은 순위
  const line = (r: RankRow) => (
    <li key={r.fd_player_id} className={`flex items-center gap-2.5 border-b border-line py-1.5 text-sm last:border-0 ${r.team_fd_id === MILAN_FD_ID ? "-mx-2 rounded bg-red-soft px-2 font-bold" : ""}`}>
      <span className="tabular w-5 shrink-0 text-right text-xs text-muted">{rankOf(r)}</span>
      <TeamCrest team={r.team_fd_id ? teams[r.team_fd_id] : null} size={16} />
      <span className="min-w-0 flex-1 truncate">{r.player_name}</span>
      {sub && <span className="hidden shrink-0 text-xs text-muted sm:inline">{sub(r)}</span>}
      <span className="tabular w-7 shrink-0 text-right font-display text-lg leading-none">{value(r)}</span>
    </li>
  );
  return (
    <Card title={title}>
      <ol>{top.map(line)}</ol>
      {milanBelow.length > 0 && (
        <div className="mt-2 border-t border-dashed border-line-2 pt-2">
          <p className="mb-1 text-xs font-semibold text-muted">10위 밖 밀란 선수</p>
          <ol>{milanBelow.map(line)}</ol>
        </div>
      )}
    </Card>
  );
}

/** 경고·퇴장 장수를 카드 모양과 숫자로 (숫자만 있으면 무슨 값인지 모름) */
function CardCount({ yellow, red }: { yellow: number; red: number }) {
  return (
    <span className="flex items-center gap-2 font-sans text-sm font-bold">
      {yellow > 0 && <span className="flex items-center gap-1" title={`경고 ${yellow}장`}><span aria-hidden className="inline-block h-3.5 w-2.5 rounded-[2px] bg-[#f2c200]" />{yellow}<span className="sr-only">장 경고</span></span>}
      {red > 0 && <span className="flex items-center gap-1" title={`퇴장 ${red}회`}><span aria-hidden className="inline-block h-3.5 w-2.5 rounded-[2px] bg-red" />{red}<span className="sr-only">회 퇴장</span></span>}
    </span>
  );
}

function SquadList({ title, note, items, scope }: { title: string; note: string; items: { p: SquadPlayer; value: React.ReactNode; sub: string }[]; scope?: React.ReactNode }) {
  return (
    <Card title={title} scope={scope} action={<span className="text-xs text-muted">{note}</span>}>
      {items.length === 0 ? <Empty title="해당 선수가 없어요" /> : (
        <ol>
          {items.map(({ p, value, sub }, i) => (
            <li key={p.id} className="flex items-center gap-2.5 border-b border-line py-1.5 text-sm last:border-0">
              <span className="tabular w-5 shrink-0 text-right text-xs text-muted">{i + 1}</span>
              <Link href={`/players/${p.id}`} className="min-w-0 flex-1 truncate hover:text-red-ink">{p.name_ko ?? p.name}</Link>
              {sub && <span className="hidden shrink-0 text-xs text-muted sm:inline">{sub}</span>}
              <span className="tabular shrink-0 text-right font-display text-lg leading-none">{value}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
