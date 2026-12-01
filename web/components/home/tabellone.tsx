import { ScopeChip } from "@/components/scope-chip";
import type { CupStandings, Match, MatchOverview, Standings, Team } from "@/lib/data";
import { MiniStandings } from "./mini-standings";
import { num } from "@/lib/format";
import { ResultBadge, SectionLabel } from "@/components/ui";

function Panel({ label, children, foot, footTone = "muted", scope }: {
  label: string; children: React.ReactNode; foot?: string; footTone?: "muted" | "good" | "bad"; scope?: React.ReactNode;
}) {
  const footColor = footTone === "good" ? "text-good" : footTone === "bad" ? "text-red-ink" : "text-muted";
  return (
    <div className="rounded-lg border border-line bg-surface px-5 py-[18px]">
      <p className="flex items-center gap-1.5 text-[13px] text-muted">{label}{scope}</p>
      <div className="mt-1.5">{children}</div>
      {foot && <p className={`mt-1.5 text-[13px] ${footColor}`}>{foot}</p>}
    </div>
  );
}

/** TABELLONE: 전광판 스타일 핵심 지표 + xG 막대 */
export function Tabellone({ standings, overview, teams, el }: {
  standings: Standings; overview: MatchOverview; teams: Record<number, Team>; el: CupStandings;
}) {
  const m = standings.milan;
  const change = standings.positionChange;
  const leader = standings.table[0];
  const gap = m && leader && leader.team_fd_id !== m.team_fd_id ? leader.points - m.points : 0;
  const rankFoot = [
    m && leader && leader.team_fd_id !== m.team_fd_id ? `1위와 승점 ${gap}점 차` : m ? "리그 선두" : null,
    change == null ? "지난 라운드 비교 전" : change === 0 ? "순위 변동 없음" : `${Math.abs(change)}계단 ${change > 0 ? "상승" : "하락"}`,
  ].filter(Boolean).join(" · ");
  const concededRank = m ? [...standings.table].sort((a, b) => a.goals_against - b.goals_against).findIndex((r) => r.team_fd_id === m.team_fd_id) + 1 : null;
  const last = overview.recent.at(-1);

  return (
    <section id="tabellone" className="flex flex-col gap-[18px]">
      <SectionLabel title="TABELLONE" ko="전광판" scope={<ScopeChip fixed="SA" />} sub="핵심 지표" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        <Panel label="리그 순위" foot={rankFoot} footTone={change ? (change > 0 ? "good" : "bad") : "muted"}>
          <p className="font-display text-[52px] leading-none text-red-ink">{m?.position ?? "—"}<span className="text-[22px] text-ink"> 위</span></p>
        </Panel>
        <Panel label="승점" foot={m ? `${m.played}경기 ${m.won}승 ${m.draw}무 ${m.lost}패` : undefined}>
          <p className="font-display text-[52px] leading-none">{m ? m.points : "—"}</p>
        </Panel>
        <Panel label="최근 5경기" scope={<ScopeChip fixed="ALL" />} foot={last ? `왼쪽이 오래된 경기 · 최근 ${last.opponent_name}전 ${last.milan_goals}:${last.opponent_goals}` : undefined}>
          <div className="mt-1.5 flex gap-1.5">
            {overview.recent.length ? overview.recent.map((r: Match) => (
              <span key={r.id} title={`${r.opponent_name} ${r.milan_goals}:${r.opponent_goals}`}><ResultBadge result={r.result} size="lg" /></span>
            )) : <span className="text-muted">—</span>}
          </div>
        </Panel>
        <Panel label="득점 / 실점" foot={m ? `득실차 ${m.goals_for - m.goals_against > 0 ? "+" : ""}${m.goals_for - m.goals_against} · 리그 최소 실점 ${concededRank}위` : undefined}>
          <p className="font-display text-[52px] leading-none">{m ? m.goals_for : "—"}<span className="text-[22px] text-muted"> / {m ? m.goals_against : "—"}</span></p>
        </Panel>
      </div>
      <MiniStandings standings={standings} teams={teams} el={el} />
      {overview.xgSeries.length > 0 && <XgPanel overview={overview} />}
    </section>
  );
}

export function XgPanel({ overview }: { overview: MatchOverview }) {
  const series = overview.xgSeries;
  const max = Math.max(1, ...series.flatMap((s) => [s.xgFor, s.xgAgainst]));
  return (
    <div className="rounded-lg border border-line bg-surface px-6 py-[22px]">
      <div className="mb-4 flex flex-wrap justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">경기 내용 참고 · xG 득 vs 실</h2>
          <p className="mt-1 text-[13px] text-muted">xG는 만들어낸 찬스의 질을 보는 보조 지표예요. 결과가 운이었는지 볼 때 참고하세요.</p>
        </div>
        <div className="flex gap-4 text-[13px] text-muted">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-red" />밀란</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-[#e8e8e8]" />상대</span>
        </div>
      </div>
      {series.length === 0 ? (
        <div className="flex h-[170px] flex-col items-center justify-center gap-1 border-b border-line-2 text-center">
          <p className="font-label text-xl font-semibold text-red-ink">IN MANUTENZIONE · 점검 중</p>
          <p className="max-w-md text-[13px] leading-relaxed text-muted">
            xG 소스인 Understat이 11월 초부터 사이트 점검 중이에요. 복구되면 시즌 전체 경기를 자동으로 채워 이 자리에 막대로 보여줘요.
          </p>
        </div>
      ) : (
        <>
          <div role="img" aria-label={`최근 ${series.length}경기 xG 득실: ${series.map((s) => `${s.opponent} ${num(s.xgFor, 1)} 대 ${num(s.xgAgainst, 1)}`).join(", ")}`}
            className="flex h-[170px] items-end gap-4 border-b border-line-2">
            {series.map((s, i) => (
              <div key={i} className="flex h-full flex-1 items-end gap-[3px]" title={`${s.opponent} · xG ${num(s.xgFor, 2)} : ${num(s.xgAgainst, 2)}`}>
                <div className="flex-1 bg-red" style={{ height: `${(s.xgFor / max) * 100}%` }} />
                <div className="flex-1 bg-[#e8e8e8]" style={{ height: `${(s.xgAgainst / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 font-label text-sm text-muted">
            {series.map((s, i) => <span key={i} className="flex-1 text-center">{s.label}</span>)}
          </div>
        </>
      )}
    </div>
  );
}
