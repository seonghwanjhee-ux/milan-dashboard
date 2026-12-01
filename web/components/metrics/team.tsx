import type { Lineup, Match, PaceRow, SeasonEvent, StandingRow } from "@/lib/data";
import {
  BINS, byFormation, byOpponentRank, finishedIn, firstGoal, goalsBy15, homeAway, paceVsLastSeason, ppg, remainingSchedule,
  SCOPES, winPct, type Record3, type Scope,
} from "@/lib/metrics";
import { ScopeChip } from "@/components/scope-chip";
import { Card } from "@/components/ui";
import { CommentBadge } from "@/components/community/comment-badge";

/** 두 범위를 다 그려 두고 토글로 하나만 (globals.css .scope-sa/.scope-all) */
function ByScope({ render }: { render: (s: Scope) => React.ReactNode }) {
  return <>{SCOPES.map((s) => <div key={s} className={s === "SA" ? "scope-sa" : "scope-all"}>{render(s)}</div>)}</>;
}

const rec = (r: Record3) => `${r.w}승 ${r.d}무 ${r.l}패`;

function RecordRow({ label, r, sub }: { label: string; r: Record3; sub?: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm last:border-0">
      <span className="min-w-0"><span className="font-medium">{label}</span>{sub && <span className="ml-1.5 text-xs text-muted">{sub}</span>}</span>
      <span className="tabular shrink-0 text-right">
        {r.p ? <>{rec(r)} <span className="text-xs text-muted">· {r.p}경기 · 승점 {ppg(r).toFixed(1)}/경기</span></> : <span className="text-muted">경기 없음</span>}
      </span>
    </li>
  );
}

/** 시간대별 득실: 가운데 축에서 왼쪽 득점(빨강)·오른쪽 실점(회색) */
function GoalsBy15({ matches, events }: { matches: Match[]; events: SeasonEvent[] }) {
  const { gf, ga } = goalsBy15(matches, events);
  const max = Math.max(1, ...gf, ...ga);
  return (
    <div>
      <div className="mb-2 flex justify-between text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red" />득점 {gf.reduce((a, b) => a + b, 0)}</span>
        <span className="flex items-center gap-1.5">실점 {ga.reduce((a, b) => a + b, 0)}<span className="h-2.5 w-2.5 rounded-sm bg-[#e8e8e8]" /></span>
      </div>
      <ul className="flex flex-col gap-1.5" aria-label="15분 단위 득점과 실점">
        {BINS.map((b, i) => (
          <li key={b} className="grid grid-cols-[1fr_4.2rem_1fr] items-center gap-1.5 text-xs" title={`${b}분 · 득점 ${gf[i]} · 실점 ${ga[i]}`}>
            <div className="flex items-center justify-end gap-1.5">
              <span className="tabular font-bold">{gf[i] || ""}</span>
              <span className="h-3 rounded-l-[4px] bg-red" style={{ width: `${(gf[i] / max) * 100}%` }} />
            </div>
            <span className="tabular text-center text-muted">{b}′</span>
            <div className="flex items-center gap-1.5">
              <span className="h-3 rounded-r-[4px] bg-[#e8e8e8]" style={{ width: `${(ga[i] / max) * 100}%` }} />
              <span className="tabular text-muted">{ga[i] || ""}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TeamMetrics({ matches, events, lineups, table, pace, lastPace }: {
  matches: Match[]; events: SeasonEvent[]; lineups: Lineup[]; table: StandingRow[]; pace: PaceRow[]; lastPace: PaceRow[];
}) {
  const remaining = remainingSchedule(matches, table);
  const vsLast = paceVsLastSeason(pace, lastPace);
  const chip = <ScopeChip />;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Card title="시간대별 득실" scope={chip} action={<CommentBadge kind="chart" targetKey="stats:goals_by_15" />}>
        <ByScope render={(s) => <GoalsBy15 matches={finishedIn(matches, s)} events={events} />} />
        <p className="mt-3 text-xs text-muted">전반·후반 추가시간 골은 45분·90분 구간에 넣었어요. 득점 시간: 위키백과 경기 기록.</p>
      </Card>

      <Card title="선제골 · 선실점" scope={chip} action={<CommentBadge kind="chart" targetKey="stats:first_goal" />}>
        <ByScope render={(s) => {
          const f = firstGoal(finishedIn(matches, s), events);
          return (
            <>
              <ul>
                <RecordRow label="먼저 넣었을 때" r={f.scored} />
                <RecordRow label="먼저 내줬을 때" r={f.conceded} />
              </ul>
              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-md bg-surface-2 py-2"><p className="text-xs text-muted">역전승</p><p className="font-display text-2xl">{f.comebacks}</p></div>
                <div className="rounded-md bg-surface-2 py-2"><p className="text-xs text-muted">역전패</p><p className="font-display text-2xl">{f.blown}</p></div>
              </div>
              {f.goalless > 0 && <p className="mt-2 text-xs text-muted">0:0 {f.goalless}경기는 빼고 셌어요.</p>}
            </>
          );
        }} />
      </Card>

      <Card title="홈 / 원정" scope={chip}>
        <ByScope render={(s) => {
          const h = homeAway(finishedIn(matches, s));
          return (
            <ul>
              <RecordRow label="홈" r={h.home} sub={`${h.home.gf}득 ${h.home.ga}실`} />
              <RecordRow label="원정" r={h.away} sub={`${h.away.gf}득 ${h.away.ga}실`} />
            </ul>
          );
        }} />
      </Card>

      <Card title="상대 순위별 성적" scope={<ScopeChip fixed="SA" />} action={<span className="text-xs text-muted">상대의 지금 순위 기준</span>}>
        <ul>
          {byOpponentRank(finishedIn(matches, "SA"), table).map((g) => <RecordRow key={g.label} label={`${g.label} 상대`} r={g.r} />)}
        </ul>
      </Card>

      <Card title="포메이션별 성적" scope={chip} action={<CommentBadge kind="chart" targetKey="stats:formations" />}>
        <ByScope render={(s) => {
          const rows = byFormation(finishedIn(matches, s), lineups);
          return rows.length ? (
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-1.5 font-medium">포메이션</th><th className="py-1.5 text-right font-medium">경기</th>
                <th className="py-1.5 text-right font-medium">승률</th><th className="py-1.5 text-right font-medium">경기당 득·실</th>
              </tr></thead>
              <tbody>
                {rows.map(({ formation, r }) => (
                  <tr key={formation} className={`border-b border-line last:border-0 ${r.p < 3 ? "text-muted" : ""}`}>
                    <td className="py-1.5 font-medium">{formation}</td>
                    <td className="tabular py-1.5 text-right">{r.p}</td>
                    <td className="tabular py-1.5 text-right">{winPct(r)}%</td>
                    <td className="tabular py-1.5 text-right">{(r.gf / r.p).toFixed(1)} · {(r.ga / r.p).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-sm text-muted">라인업 기록이 없어요.</p>;
        }} />
        <p className="mt-2 text-xs text-muted">3경기 미만은 흐리게 표시했어요.</p>
      </Card>

      <Card title="남은 일정 난이도" scope={<ScopeChip fixed="SA" />}>
        {remaining.avg == null ? <p className="text-sm text-muted">남은 리그 경기가 없어요.</p> : (
          <>
            <p className="font-display text-[44px] leading-none">{remaining.avg.toFixed(1)}<span className="ml-1 font-sans text-sm text-muted">위 (남은 상대 평균 순위)</span></p>
            <p className="mt-2 text-sm text-muted">
              리그 평균 {remaining.leagueAvg.toFixed(1)}위보다 {remaining.avg < remaining.leagueAvg ? "강한" : "약한"} 상대가 남았어요.
            </p>
            <ul className="mt-3 grid grid-cols-3 gap-2 text-center">
              <li className="rounded-md bg-surface-2 py-2"><p className="text-xs text-muted">남은 경기</p><p className="font-display text-xl">{remaining.games}</p></li>
              <li className="rounded-md bg-surface-2 py-2"><p className="text-xs text-muted">다음 5경기</p><p className="font-display text-xl">{remaining.next5?.toFixed(1) ?? "—"}위</p></li>
              <li className="rounded-md bg-surface-2 py-2"><p className="text-xs text-muted">1~6위 상대</p><p className="font-display text-xl">{remaining.top6}</p></li>
            </ul>
          </>
        )}
      </Card>

      {vsLast && (
        <Card title="지난 시즌 대비 페이스" scope={<ScopeChip fixed="SA" />} action={<span className="text-xs text-muted">{vsLast.matchday}라운드 기준</span>}>
          <div className="flex items-end gap-6">
            <div><p className="text-xs text-muted">이번 시즌</p><p className="font-display text-[44px] leading-none">{vsLast.points}</p></div>
            <div><p className="text-xs text-muted">지난 시즌</p><p className="font-display text-[44px] leading-none text-muted">{vsLast.lastPoints ?? "—"}</p></div>
            {vsLast.diff != null && (
              <p className={`mb-1 font-display text-2xl ${vsLast.diff > 0 ? "text-good" : vsLast.diff < 0 ? "text-red-ink" : "text-muted"}`}>
                {vsLast.diff > 0 ? `+${vsLast.diff}` : vsLast.diff}
              </p>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">같은 라운드까지 쌓은 승점 (football-data.org 2025-26 결과).</p>
        </Card>
      )}
    </div>
  );
}
