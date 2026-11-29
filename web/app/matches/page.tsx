import Link from "next/link";
import type { Metadata } from "next";
import { getLineups, getMatches, getSeason, getStandings, getTeams, MILAN_FD_ID, type Lineup, type Match, type Team } from "@/lib/data";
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
  const [matches, standings, lineups, teams] = await Promise.all([getMatches(season), getStandings(season), getLineups(season), getTeams()]);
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
      <SectionLabel title="PARTITE" tone="red"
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

        <Card title="세리에A 순위" action={standings.snapshotDate ? <span className="text-xs text-muted">{plainDate(standings.snapshotDate, false)} 기준</span> : null}>
          {standings.table.length === 0 ? <Empty title="순위 데이터가 없습니다" /> : (
            <table className="tabular w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 pr-2 font-medium">#</th><th className="py-2 font-medium">팀</th>
                <th className="py-2 text-right font-medium">경기</th><th className="py-2 text-right font-medium">득실</th><th className="py-2 text-right font-medium">승점</th>
              </tr></thead>
              <tbody>
                {standings.table.map((r) => {
                  const milan = r.team_fd_id === MILAN_FD_ID;
                  return (
                    <tr key={r.team_fd_id} className={`border-b border-line last:border-0 ${milan ? "bg-red-soft font-bold" : ""}`}>
                      <td className="py-1.5 pr-2 text-muted">{r.position}</td>
                      <td className="py-1.5"><span className="flex items-center gap-2"><TeamCrest team={teams[r.team_fd_id]} size={18} />{r.team_name}</span></td>
                      <td className="py-1.5 text-right">{r.played}</td>
                      <td className="py-1.5 text-right">{r.goals_for - r.goals_against > 0 ? "+" : ""}{r.goals_for - r.goals_against}</td>
                      <td className="py-1.5 text-right font-semibold">{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </Container>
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
        <p className="truncate font-medium">
          <span className={`mr-1.5 text-xs ${m.is_home ? "text-info" : "text-muted"}`}>{m.is_home ? "홈" : "원정"}</span>
          <span className="inline-flex items-center gap-1.5 align-middle"><TeamCrest team={crest} size={20} />
            {finished ? <Link href={`/matches/${m.id}`} className="hover:text-red-ink hover:underline">{m.opponent_name}</Link> : m.opponent_name}
          </span>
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
