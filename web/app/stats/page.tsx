import type { Metadata } from "next";
import Link from "next/link";
import { getLeaguePace, getMatches, getMatchOverview, getScorers, getSeason, getSquad, getStandings, getTeams, MILAN_FD_ID, type Scorer, type SquadPlayer, type Team } from "@/lib/data";
import { num, plainDate } from "@/lib/format";
import { TeamCrest } from "@/components/brand";
import { PaceChart } from "@/components/charts/pace-chart";
import { XgPanel } from "@/components/home/tabellone";
import { Card, Container, Empty, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "통계" };

const MIN_MINUTES = 270; // 90분당 지표는 3경기 분량 이상 뛴 선수만

export default async function StatsPage() {
  const season = await getSeason();
  const [scorers, standings, pace, teams, squad, matches, overview] = await Promise.all([
    getScorers(season), getStandings(season), getLeaguePace(season), getTeams(), getSquad(season), getMatches(season), getMatchOverview(season),
  ]);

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

  // 팀 안 순위 (전 대회 합계, Transfermarkt)
  const played = matches.filter((m) => m.result != null).length;
  const withTotals = squad.filter((p) => p.total && p.total.minutes > 0);
  const per90 = withTotals.filter((p) => p.total!.minutes >= MIN_MINUTES)
    .map((p) => ({ p, v: ((p.total!.goals + p.total!.assists) / p.total!.minutes) * 90 })).sort((a, b) => b.v - a.v).slice(0, 8);
  const minutes = [...withTotals].sort((a, b) => b.total!.minutes - a.total!.minutes).slice(0, 8);
  const cards = withTotals.filter((p) => p.total!.yellow_cards + p.total!.red_cards + p.total!.second_yellow_cards > 0)
    .sort((a, b) => (b.total!.red_cards + b.total!.second_yellow_cards) - (a.total!.red_cards + a.total!.second_yellow_cards) || b.total!.yellow_cards - a.total!.yellow_cards).slice(0, 8);

  return (
    <Container className="flex flex-col gap-10 pb-[72px] pt-10">
      <h1 className="sr-only">통계</h1>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="CLASSIFICHE" tone="red" sub={`세리에A 개인 순위${scorers.snapshotDate ? ` · ${plainDate(scorers.snapshotDate, false)} 기준` : ""}`} />
        {rows.length === 0 ? <Empty title="순위 데이터가 아직 없어요" /> : (
          <div className="grid gap-4 lg:grid-cols-3">
            <RankList title="득점" rows={by("goals")} value={(r) => r.goals} sub={(r) => (r.penalties ? `PK ${r.penalties}` : "")} teams={teams} />
            <RankList title="도움" rows={by("assists")} value={(r) => r.assists} teams={teams} />
            <RankList title="공격포인트 (골+도움)" rows={by("ga")} value={(r) => r.ga} sub={(r) => `${r.goals}골 ${r.assists}도움`} teams={teams} />
          </div>
        )}
        <p className="text-xs text-muted">출처 football-data.org (리그 득점 상위 50명 안에서 계산). 도움 기록이 없는 선수는 0으로 셉니다.</p>
      </section>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="ANDAMENTO" sub="세리에A 라운드별 누적 · 연기된 경기는 원래 라운드에 넣어 계산" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="승점 페이스">{milanPace.length ? <PaceChart series={series} unit="점" /> : <Empty title="경기 결과가 아직 없어요" />}</Card>
          <Card title="밀란 득점·실점 페이스">{milanPace.length ? <PaceChart series={goals} unit="골" /> : <Empty title="경기 결과가 아직 없어요" />}</Card>
        </div>
        <XgPanel overview={overview} />
      </section>

      <section className="flex flex-col gap-[18px]">
        <SectionLabel title="LA SQUADRA" tone="red" sub={`밀란 안 순위 · 전 대회 합계 · ${played}경기 기준`}
          action={<Link href="/players" className="font-label text-[15px] font-semibold text-muted hover:text-ink">전체 기록 →</Link>} />
        <div className="grid gap-4 lg:grid-cols-3">
          <SquadList title="90분당 공격포인트" note={`${MIN_MINUTES}분 이상 뛴 선수`} items={per90.map(({ p, v }) => ({ p, value: v.toFixed(2), sub: `${p.total!.goals}골 ${p.total!.assists}도움 · ${num(p.total!.minutes)}′` }))} />
          <SquadList title="출전시간" note={`팀 전체 ${num(played * 90)}분 중`} items={minutes.map((p) => ({ p, value: `${num(p.total!.minutes)}′`, sub: `${Math.round((p.total!.minutes / Math.max(1, played * 90)) * 100)}% · ${p.total!.appearances}경기` }))} />
          <SquadList title="카드" note="퇴장 많은 순 → 경고 많은 순" items={cards.map((p) => ({ p, value: <CardCount yellow={p.total!.yellow_cards} red={p.total!.red_cards + p.total!.second_yellow_cards} />, sub: "" }))} />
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

function SquadList({ title, note, items }: { title: string; note: string; items: { p: SquadPlayer; value: React.ReactNode; sub: string }[] }) {
  return (
    <Card title={title} action={<span className="text-xs text-muted">{note}</span>}>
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
