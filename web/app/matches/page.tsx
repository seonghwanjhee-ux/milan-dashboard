import Link from "next/link";
import type { Metadata } from "next";
import { getCupStandings, getLineups, getMatches, getSeason, getStandings, getTeams, MILAN_FD_ID, type Lineup, type Match, type Team } from "@/lib/data";
import { StandingsTable, TiebreakRules, type Zone } from "@/components/standings-table";
import { TeamCrest } from "@/components/brand";
import { kstDateTime, plainDate } from "@/lib/format";
import { COMPETITION, roundLabel } from "@/lib/labels";
import { shortFormation } from "@/components/home/formazione";
import { LineupSource, Pitch } from "@/components/lineup/pitch";
import { Badge, Card, Container, Empty, ResultBadge, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "경기 데이터" };

const monthFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long" });

export default async function MatchesPage() {
  const season = await getSeason();
  const [matches, standings, lineups, teams, el] = await Promise.all([
    getMatches(season), getStandings(season), getLineups(season), getTeams(), getCupStandings(season, "EL"),
  ]);
  // 끝난 경기는 실제 선발, 아직 안 한 경기는 예상 선발
  const lineupOf = (m: Match) =>
    lineups.find((l) => l.match_id === m.id && l.kind === "actual") ?? lineups.find((l) => l.match_id === m.id && l.kind === "predicted");

  // 위에서부터: 다음 경기 → 지난 경기(최근 경기가 위) → 남은 일정(가까운 경기가 위)
  const played = matches.filter((m) => m.result != null).reverse();
  const upcoming = matches.filter((m) => m.result == null);
  const sections: { title: string; groups: [string, Match[]][] }[] = [
    { title: "다음 경기", groups: upcoming.length ? [["", upcoming.slice(0, 1)] as [string, Match[]]] : [] },
    { title: "지난 경기", groups: byMonth(played) },
    { title: "남은 일정", groups: byMonth(upcoming.slice(1)) },
  ].filter((sec) => sec.groups.length > 0);
  const counts = Object.entries(matches.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.competition_code]: (acc[m.competition_code] ?? 0) + 1 }), {}));

  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <h1 className="sr-only">경기 데이터</h1>
      <SectionLabel title="PARTITE" ko="경기" tone="red"
        sub={`${season}-${String(season + 1).slice(2)} 시즌 · ${counts.map(([c, n]) => `${COMPETITION[c] ?? c} ${n}`).join(" · ")}`} />

      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card title="일정·결과">
          {matches.length === 0 ? <Empty title="경기 데이터가 없습니다" /> : (
            <div className="flex flex-col gap-7">
              {sections.map((sec) => (
                <section key={sec.title} className="flex flex-col gap-3">
                  <h3 className="border-b border-line pb-1.5 font-han text-lg">{sec.title}</h3>
                  {sec.groups.map(([month, list]) => (
                    <div key={month || sec.title}>
                      {month && <h4 className="mb-2 font-label text-[15px] font-semibold text-muted">{month}</h4>}
                      <ul className="divide-y divide-line rounded-lg border border-line">
                        {list.map((m) => <MatchRow key={m.id} m={m} lineup={lineupOf(m)} crest={m.opponent_fd_id ? teams[m.opponent_fd_id] : null} />)}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
        </Card>

        <div className="flex min-w-0 flex-col gap-5">
          <div id="standings" className="scroll-mt-24">
          <Card title="세리에A 순위" action={standings.snapshotDate ? <span className="text-xs text-muted">{plainDate(standings.snapshotDate, false)} 기준 · football-data.org</span> : null}>
            {standings.table.length === 0 ? <Empty title="순위 데이터가 없습니다" /> : (
              <StandingsTable
                rows={standings.table.map((r) => ({ ...r, crest: teams[r.team_fd_id] ?? null, isMilan: r.team_fd_id === MILAN_FD_ID }))}
                zones={SA_ZONES}
                footer={<TiebreakRules><SerieATiebreak /></TiebreakRules>}
              />
            )}
          </Card>
          </div>

          <Card title="유로파리그 리그 페이즈"
            action={el.snapshotDate ? <span className="text-xs text-muted">{plainDate(el.snapshotDate, false)} 기준</span> : null}>
            {el.table.length === 0 ? <Empty title="유로파리그 순위가 아직 없어요" /> : (
              <StandingsTable
                rows={el.table.map((r) => ({ ...r, isMilan: r.team_name === "Milan" || r.team_name === "AC Milan" }))}
                zones={EL_ZONES}
                footer={
                  <>
                    <TiebreakRules><EuropaTiebreak /></TiebreakRules>
                    <p className="text-xs text-muted">
                      출처: {el.sourceUrl ? <a href={el.sourceUrl} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">위키백과</a> : "위키백과"} (CC BY-SA) ·
                      편집자가 경기 뒤 갱신해서 반영이 몇 시간 늦을 수 있어요.
                    </p>
                  </>
                }
              />
            )}
          </Card>
        </div>
      </div>
    </Container>
  );
}

// 순위 구간. 세리에A는 기본 배정(컵 우승팀·유럽 성적에 따라 바뀔 수 있음), 유로파리그는 대회 방식 그대로
const SA_ZONES: Zone[] = [
  { from: 1, to: 4, label: "챔피언스리그", color: "var(--info)" },
  { from: 18, to: 20, label: "강등", color: "var(--red-ink)" },
];
const EL_ZONES: Zone[] = [
  { from: 1, to: 8, label: "16강 직행", color: "var(--good)" },
  { from: 9, to: 24, label: "플레이오프", color: "var(--warn)" },
  { from: 25, to: 36, label: "탈락", color: "var(--line-2)" },
];

function SerieATiebreak() {
  return (
    <>
      <p><b className="text-ink-2">두 팀이 같을 때</b> ① 두 팀 맞대결 승점 → ② 맞대결 득실차 → ③ 전체 득실차 → ④ 전체 득점 → ⑤ 추첨</p>
      <p><b className="text-ink-2">세 팀 이상 같을 때</b> 같은 팀끼리만 모은 &lsquo;미니 리그&rsquo;로 ① 승점 → ② 득실차 → ③ 전체 득실차 → ④ 전체 득점 → ⑤ 추첨</p>
      <p><b className="text-ink-2">예외</b> 시즌이 끝났을 때 1위(우승)나 강등이 갈리는 자리에서 승점이 같으면 위 기준 대신 단판 플레이오프(spareggio)를 치러요.</p>
      <p className="text-xs">2022-23 시즌부터 적용된 규정(이탈리아 언론 보도 기준)이에요. 시즌 중 표는 football-data.org 순위를 그대로 보여줘요.</p>
    </>
  );
}

function EuropaTiebreak() {
  return (
    <>
      <p><b className="text-ink-2">맞대결은 보지 않아요.</b> 승점이 같으면 리그 페이즈 전체 기록으로 ① 득실차 → ② 득점 → ③ 원정 득점 → ④ 승리 수 → ⑤ 원정 승리 수</p>
      <p><b className="text-ink-2">마지막 8라운드가 끝난 뒤에는</b> 이어서 ⑥ 상대한 팀들의 승점 합 → ⑦ 상대한 팀들의 득실차 합 → ⑧ 상대한 팀들의 득점 합 → ⑨ 징계 점수(경고 1·퇴장 3, 적을수록 위) → ⑩ 클럽 계수</p>
      <p className="text-xs">7라운드까지는 ⑤까지 같으면 같은 순위로 두고 팀 이름순으로 적어요. UEFA 2025/26 규정(제18조) 기준이에요.</p>
    </>
  );
}

/** 정렬 순서를 지킨 채 KST 월별로 묶기 */
function byMonth(list: Match[]): [string, Match[]][] {
  const months = new Map<string, Match[]>();
  for (const m of list) {
    const key = monthFmt.format(new Date(m.kickoff_at));
    months.set(key, [...(months.get(key) ?? []), m]);
  }
  return [...months];
}

function MatchRow({ m, lineup, crest }: { m: Match; lineup?: Lineup; crest: Team | null }) {
  const finished = m.result != null;
  return (
    <li className="px-3 py-2.5 text-sm">
      <div className="flex items-center gap-3">
      <div className="w-24 shrink-0 sm:w-28">
        <Badge tone={m.competition_code === "SA" ? "neutral" : "dark"}>{COMPETITION[m.competition_code] ?? m.competition_name}</Badge>
        <p className="mt-1 truncate text-xs text-muted">{roundLabel(m)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 font-medium">
          <span className={`shrink-0 text-xs ${m.is_home ? "text-info" : "text-muted"}`}>{m.is_home ? "홈" : "원정"}</span>
          <TeamCrest team={crest} name={m.opponent_name} size={20} />
          {finished ? <Link href={`/matches/${m.id}`} className="min-w-0 truncate hover:text-red-ink hover:underline">{m.opponent_name}</Link>
            : <span className="min-w-0 truncate">{m.opponent_name}</span>}
        </p>
        <p className="tabular text-xs text-muted">{kstDateTime(m.kickoff_at, m.kickoff_time_tbd)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {finished ? (
          <>
            <span className="font-display text-xl leading-none">{m.milan_goals}:{m.opponent_goals}</span>
            <ResultBadge result={m.result} />
          </>
        ) : m.status === "POSTPONED" ? <Badge tone="warn">연기</Badge> : <span className="text-xs text-muted">예정</span>}
      </div>
      </div>
      {finished && (
        <Link href={`/matches/${m.id}`} className="mt-2 inline-block font-label text-[15px] font-semibold text-muted hover:text-ink">
          ▸ 경기 기록 · 라인업{lineup?.formation ? ` ${shortFormation(lineup.formation)}` : ""}
        </Link>
      )}
      {lineup && !finished && (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none font-label text-[15px] font-semibold text-muted hover:text-ink">
            <span className="inline-block transition-transform group-open:rotate-90">▸</span>
            {" "}{lineup.kind === "predicted" ? "예상 라인업" : "선발 라인업"} · {shortFormation(lineup.formation)}
          </summary>
          <div className="mt-3 flex flex-col gap-2 pb-1">
            <Pitch lineup={lineup} className="max-w-[320px]" />
            <div className="mx-auto max-w-[320px]"><LineupSource lineup={lineup} /></div>
          </div>
        </details>
      )}
    </li>
  );
}
