import type { H2H, Match, Odds, PaceRow, Standings, Team } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { COMPETITION, roundLabel } from "@/lib/labels";
import { TeamCrest } from "@/components/brand";
import { ResultBadge, SectionLabel } from "@/components/ui";
import { ScorePrediction } from "@/components/fan/votes";

const KST_DAY = (ms: number) => Math.floor((ms + 9 * 3600_000) / 86_400_000);

/** 누적 승점 차이로 최근 경기 결과(승·무·패)를 되살린다 */
function formOf(pace: PaceRow[] | undefined, n = 5): ("W" | "D" | "L")[] {
  if (!pace) return [];
  return pace.map((r, i) => r.points - (i ? pace[i - 1].points : 0)).slice(-n)
    .map((d) => (d === 3 ? "W" : d === 1 ? "D" : "L"));
}

/** PROSSIME PARTITE: 다가오는 경기들. 맨 앞 경기는 상대 전적·상대 흐름까지 */
export function Prossime({ upcoming, teams, h2h, standings, pace, today, odds }: {
  upcoming: Match[]; teams: Record<number, Team>; h2h: Record<number, H2H>; standings: Standings;
  pace: Record<number, PaceRow[]>; today: number; odds: Record<number, Odds>;
}) {
  if (upcoming.length === 0) return null;
  return (
    <section id="prossime" className="flex flex-col gap-[18px]">
      <SectionLabel title="PROSSIME PARTITE" ko="다음 경기" sub={`다가오는 ${upcoming.length}경기`} />
      <ul className="grid gap-3 md:grid-cols-2">
        {upcoming.map((m, i) => {
          const opp = m.opponent_fd_id ? teams[m.opponent_fd_id] : null;
          const days = KST_DAY(new Date(m.kickoff_at).getTime()) - today;
          const row = m.opponent_fd_id ? standings.table.find((r) => r.team_fd_id === m.opponent_fd_id) : undefined;
          const form = m.opponent_fd_id ? formOf(pace[m.opponent_fd_id]) : [];
          const h = h2h[m.id];
          return (
            <li key={m.id} className={`flex flex-col gap-3 rounded-lg border border-line bg-surface px-5 py-[18px] ${i === 0 ? "md:col-span-2" : ""}`}>
              <div className="flex items-center gap-3">
                <TeamCrest team={opp} name={m.opponent_name} size={36} slot={{ w: 30, h: 36 }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    <span className={`mr-1.5 text-xs ${m.is_home ? "text-info" : "text-muted"}`}>{m.is_home ? "홈" : "원정"}</span>
                    {m.opponent_name}
                  </p>
                  <p className="tabular text-xs text-muted">
                    {COMPETITION[m.competition_code] ?? m.competition_name} {roundLabel(m)} · {kstDateTime(m.kickoff_at, m.kickoff_time_tbd)}
                  </p>
                </div>
                <span className="shrink-0 font-display text-2xl text-red-ink">{days <= 0 ? "D-DAY" : `D-${days}`}</span>
              </div>

              {(row || form.length > 0) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
                  {row && <span>상대 리그 {row.position}위 · 승점 {row.points}</span>}
                  {form.length > 0 && (
                    <span className="flex items-center gap-1">최근 리그 {form.length}경기 {form.map((r, j) => <ResultBadge key={j} result={r} />)}</span>
                  )}
                </div>
              )}

              {odds[m.id] && <OddsBar o={odds[m.id]} />}

              {i === 0 && (
                <div className="border-t border-line pt-3"><ScorePrediction matchId={m.id} opponent={m.opponent_name} /></div>
              )}

              {i === 0 && h && h.summary.total > 0 && (
                <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                  <div>
                    <p className="text-[13px] text-muted">상대 전적 (최근 {h.summary.total}경기, 밀란 기준)</p>
                    <p className="mt-1 font-display text-[28px] leading-none">
                      <span className="text-red-ink">{h.summary.wins}승</span> {h.summary.draws}무 <span className="text-muted">{h.summary.losses}패</span>
                    </p>
                    <div className="mt-2 flex h-2 gap-[2px]" role="img" aria-label={`${h.summary.wins}승 ${h.summary.draws}무 ${h.summary.losses}패`}>
                      <div className="rounded-l-sm bg-red" style={{ width: `${(h.summary.wins / h.summary.total) * 100}%` }} />
                      <div className="bg-[#5a5a5a]" style={{ width: `${(h.summary.draws / h.summary.total) * 100}%` }} />
                      <div className="rounded-r-sm bg-[#e8e8e8]" style={{ width: `${(h.summary.losses / h.summary.total) * 100}%` }} />
                    </div>
                    <p className="mt-1.5 text-xs text-muted">득점 {h.summary.goals_for} · 실점 {h.summary.goals_against}</p>
                  </div>
                  <ul className="flex flex-col gap-1 text-[13px]">
                    {h.matches.map((x) => (
                      <li key={x.date} className="flex items-center justify-between gap-2">
                        <span className="tabular shrink-0 text-xs text-muted">{x.date.slice(0, 7).replace("-", ".")}</span>
                        <span className="min-w-0 truncate text-right">
                          {x.home} <b className="tabular">{x.home_goals}:{x.away_goals}</b> {x.away}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 배당 기반 예상 확률. 업체 이름·링크는 보여주지 않는다 (정보 제공용, 베팅 권유 아님) */
function OddsBar({ o }: { o: Odds }) {
  const pct = (v: number) => Math.round(v * 100);
  return (
    <div>
      <div className="flex justify-between text-[13px]">
        <span className="text-muted">배당 기반 예상</span>
        <span className="tabular"><b className="text-red-ink">승 {pct(o.win)}%</b> · 무 {pct(o.draw)}% · <span className="text-muted">패 {pct(o.loss)}%</span></span>
      </div>
      <div className="mt-1 flex h-2 gap-[2px]" role="img" aria-label={`배당 기반 예상 승 ${pct(o.win)}% 무 ${pct(o.draw)}% 패 ${pct(o.loss)}%`}>
        <div className="rounded-l-sm bg-red" style={{ width: `${o.win * 100}%` }} />
        <div className="bg-[#5a5a5a]" style={{ width: `${o.draw * 100}%` }} />
        <div className="rounded-r-sm bg-[#e8e8e8]" style={{ width: `${o.loss * 100}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-faint">해외 배당 {o.bookmakers}곳을 확률로 바꿔 마진을 뺀 중앙값 · 정보 제공용이며 베팅 권유가 아니에요</p>
    </div>
  );
}
