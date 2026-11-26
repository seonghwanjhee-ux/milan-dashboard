import type { Metadata } from "next";
import { getMatches, getSeason, getStandings, MILAN_FD_ID, type Match } from "@/lib/data";
import { kstDateTime, plainDate } from "@/lib/format";
import { COMPETITION } from "@/lib/labels";
import { roundLabel } from "@/components/dashboard/next-match";
import { Badge, Card, Empty, ResultBadge } from "@/components/ui";

export const metadata: Metadata = { title: "경기" };

const monthFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long" });

export default async function MatchesPage() {
  const season = await getSeason();
  const [matches, standings] = await Promise.all([getMatches(season), getStandings(season)]);

  const months = new Map<string, Match[]>();
  for (const m of matches) {
    const key = monthFmt.format(new Date(m.kickoff_at));
    months.set(key, [...(months.get(key) ?? []), m]);
  }
  const counts = Object.entries(matches.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.competition_code]: (acc[m.competition_code] ?? 0) + 1 }), {}));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">경기 <span className="text-base font-normal text-muted">{season}-{String(season + 1).slice(2)} 시즌</span></h1>
        <p className="mt-1 text-sm text-muted">{counts.map(([c, n]) => `${COMPETITION[c] ?? c} ${n}`).join(" · ")}</p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card title="일정·결과">
          {matches.length === 0 ? <Empty title="경기 데이터가 없습니다" /> : (
            <div className="flex flex-col gap-5">
              {[...months].map(([month, list]) => (
                <section key={month}>
                  <h3 className="mb-2 text-xs font-bold text-muted">{month}</h3>
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {list.map((m) => <MatchRow key={m.id} m={m} />)}
                  </ul>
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
                      <td className="py-1.5">{r.team_name}</td>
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
    </div>
  );
}

function MatchRow({ m }: { m: Match }) {
  const finished = m.result != null;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 text-sm">
      <div className="w-24 shrink-0 sm:w-28">
        <Badge tone={m.competition_code === "SA" ? "neutral" : "dark"}>{COMPETITION[m.competition_code] ?? m.competition_name}</Badge>
        <p className="mt-1 truncate text-xs text-muted">{roundLabel(m)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          <span className={`mr-1.5 text-xs ${m.is_home ? "text-info" : "text-muted"}`}>{m.is_home ? "홈" : "원정"}</span>
          {m.opponent_name}
        </p>
        <p className="tabular text-xs text-muted">{kstDateTime(m.kickoff_at, m.kickoff_time_tbd)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {finished ? (
          <>
            <span className="tabular font-bold">{m.milan_goals}:{m.opponent_goals}</span>
            <ResultBadge result={m.result} />
          </>
        ) : m.status === "POSTPONED" ? <Badge tone="warn">연기</Badge> : <span className="text-xs text-muted">예정</span>}
      </div>
    </li>
  );
}
