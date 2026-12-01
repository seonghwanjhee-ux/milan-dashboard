import Link from "next/link";
import type { Match, SeasonEvent, SeasonPlayerMatch, SeasonStats, SquadPlayer } from "@/lib/data";
import { euro, num } from "@/lib/format";
import {
  coveredMatches, finishedIn, MIN_MINUTES, playerImpact, ppg, recentMinutes, SCOPES, startShare, winPct, type Scope,
} from "@/lib/metrics";
import { ScopeChip } from "@/components/scope-chip";
import { Card } from "@/components/ui";
import { CommentBadge } from "@/components/community/comment-badge";

const statsOf = (p: SquadPlayer, s: Scope): SeasonStats | null => (s === "SA" ? p.statsByComp.SA ?? null : p.total);
const nameOf = (p: Pick<SquadPlayer, "name" | "name_ko">) => p.name_ko ?? p.name;
const signed = (v: number | null, d = 2) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(d)}`);

function ByScope({ render }: { render: (s: Scope) => React.ReactNode }) {
  return <>{SCOPES.map((s) => <div key={s} className={s === "SA" ? "scope-sa" : "scope-all"}>{render(s)}</div>)}</>;
}

/** 기록 범위가 '전 대회'일 때 선수별 경기 기록이 언제까지 있는지 */
function CoverageNote({ matches, pms }: { matches: Match[]; pms: SeasonPlayerMatch[] }) {
  const covered = coveredMatches(matches.filter((m) => m.result != null), pms);
  const all = matches.filter((m) => m.result != null).length;
  const last = covered.at(-1);
  return (
    <p className="text-xs text-muted">
      선수별 경기 기록(출전·교체 시간)은 {last ? `${last.kickoff_at.slice(5, 10).replace("-", "/")} ${last.opponent_name}전` : "—"}까지 {covered.length}/{all}경기에 있어요
      (Transfermarkt 자동 수집 차단). 그 뒤 경기는 이 지표에서 빠져요.
    </p>
  );
}

/** 출전 시 팀 성적 + 온/오프 득실 (통계 페이지) */
export function PlayerImpactTable({ squad, matches, pms, events }: { squad: SquadPlayer[]; matches: Match[]; pms: SeasonPlayerMatch[]; events: SeasonEvent[] }) {
  return (
    <Card title="출전 시 팀 성적" scope={<ScopeChip />} action={<CommentBadge kind="chart" targetKey="stats:player_impact" />}>
      <ByScope render={(s) => {
        const fin = finishedIn(matches, s);
        const rows = squad.map((p) => ({ p, i: playerImpact(p.id, fin, pms, events) })).filter((x) => x.i.games > 0)
          .sort((a, b) => b.i.minutes - a.i.minutes);
        return (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 font-medium">선수</th>
                <th className="py-2 text-right font-medium">출전</th>
                <th className="py-2 text-right font-medium">승률</th>
                <th className="py-2 text-right font-medium">경기당 승점</th>
                <th className="py-2 text-right font-medium" title="뛰는 동안 팀 득점·실점">뛸 때 득·실</th>
                <th className="py-2 text-right font-medium" title="90분당 득실차: 뛸 때 / 안 뛸 때">90분당 득실차<br /><span className="font-normal">뛸 때 / 안 뛸 때</span></th>
              </tr></thead>
              <tbody>
                {rows.map(({ p, i }) => (
                  <tr key={p.id} className={`border-b border-line last:border-0 ${i.small ? "text-faint" : ""}`}>
                    <td className="py-1.5"><Link href={`/players/${p.id}`} className="hover:text-red-ink">{nameOf(p)}</Link></td>
                    <td className="tabular py-1.5 text-right">{i.games}경기 · {num(i.minutes)}′</td>
                    <td className="tabular py-1.5 text-right">{winPct(i.record)}%</td>
                    <td className="tabular py-1.5 text-right">{ppg(i.record).toFixed(2)}</td>
                    <td className="tabular py-1.5 text-right">{i.on.gf}·{i.on.ga}</td>
                    <td className="tabular py-1.5 text-right">
                      <span className={!i.small && i.onPer90 != null && i.offPer90 != null && i.onPer90 > i.offPer90 ? "font-bold text-good" : ""}>{signed(i.onPer90)}</span>
                      <span className="text-muted"> / {signed(i.offPer90)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }} />
      <p className="mt-3 text-xs text-muted">{MIN_MINUTES}분 미만은 회색.</p>
      <div className="mt-1"><CoverageNote matches={matches} pms={pms} /></div>
    </Card>
  );
}

/** 나이 × 출전시간 산점도. 점 색 = 계약 만료 연도 (빠를수록 진한 빨강) */
const YEAR_COLORS = ["#b3141c", "#e2343c", "#f0757a", "#f6a9ac", "#fbd5d6", "#ffffff"];
export function AgeMinutesScatter({ squad }: { squad: SquadPlayer[] }) {
  const years = [...new Set(squad.map((p) => p.contract_until?.slice(0, 4)).filter((y): y is string => !!y))].sort();
  const color = (y?: string | null) => (y ? YEAR_COLORS[Math.min(years.indexOf(y), YEAR_COLORS.length - 1)] : "#777");
  const W = 600, H = 300, L = 44, R = 12, T = 12, B = 34;
  return (
    <Card title="나이 × 출전시간" scope={<ScopeChip />} action={<span className="text-xs text-muted">점 색 = 계약 만료 연도</span>}>
      <ByScope render={(s) => {
        const pts = squad.map((p) => ({ p, age: p.age, min: statsOf(p, s)?.minutes ?? 0 })).filter((x): x is { p: SquadPlayer; age: number; min: number } => x.age != null);
        const maxMin = Math.max(90, ...pts.map((x) => x.min));
        const ages = pts.map((x) => x.age);
        const a0 = Math.min(...ages) - 1, a1 = Math.max(...ages) + 1;
        const x = (a: number) => L + ((a - a0) / (a1 - a0)) * (W - L - R);
        const y = (m: number) => T + (1 - m / maxMin) * (H - T - B);
        const top = [...pts].sort((a, b) => b.min - a.min).slice(0, 3).map((t) => t.p.id);
        const yTicks = [0, 0.5, 1].map((f) => Math.round((maxMin * f) / 100) * 100);
        return (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`나이와 출전시간: ${pts.map((t) => `${nameOf(t.p)} ${t.age}세 ${t.min}분`).join(", ")}`}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text x={L - 6} y={y(t) + 4} textAnchor="end" className="fill-[var(--muted)] text-[11px]">{num(t)}′</text>
              </g>
            ))}
            {Array.from({ length: Math.floor(a1) - Math.ceil(a0) + 1 }, (_, i) => Math.ceil(a0) + i).filter((a) => a % 2 === 0).map((a) => (
              <text key={a} x={x(a)} y={H - 12} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">{a}세</text>
            ))}
            {pts.map((t) => (
              <g key={t.p.id}>
                <circle cx={x(t.age)} cy={y(t.min)} r={6} fill={color(t.p.contract_until?.slice(0, 4))} stroke="var(--surface)" strokeWidth={2}>
                  <title>{`${nameOf(t.p)} · ${t.age}세 · ${num(t.min)}분 · 계약 ${t.p.contract_until?.slice(0, 4) ?? "미정"}`}</title>
                </circle>
                {top.includes(t.p.id) && <text x={x(t.age) + 9} y={y(t.min) + 4} className="fill-[var(--ink-2)] text-[11px]">{nameOf(t.p)}</text>}
              </g>
            ))}
          </svg>
        );
      }} />
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {years.map((y) => <li key={y} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-line-2" style={{ background: color(y) }} />{y}년 만료</li>)}
      </ul>
    </Card>
  );
}

/** 연봉 대비 공격포인트·출전시간 (연봉은 추정치) */
export function SalaryValue({ squad }: { squad: SquadPlayer[] }) {
  return (
    <Card title="연봉 대비 기여" scope={<ScopeChip />} action={<CommentBadge kind="chart" targetKey="stats:salary_value" />}>
      <ByScope render={(s) => {
        const rows = squad.filter((p) => p.salary_net_eur && (statsOf(p, s)?.minutes ?? 0) >= MIN_MINUTES)
          .map((p) => {
            const st = statsOf(p, s)!, m = p.salary_net_eur! / 1_000_000;
            return { p, st, ga: (st.goals + st.assists) / m, min: st.minutes / m };
          }).sort((a, b) => b.ga - a.ga || b.min - a.min);
        return (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[480px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 font-medium">선수</th><th className="py-2 text-right font-medium">연봉(추정)</th>
                <th className="py-2 text-right font-medium">골+도움</th><th className="py-2 text-right font-medium">공격포인트/1M€</th>
                <th className="py-2 text-right font-medium">출전시간/1M€</th>
              </tr></thead>
              <tbody>
                {rows.map(({ p, st, ga, min }) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="py-1.5"><Link href={`/players/${p.id}`} className="hover:text-red-ink">{nameOf(p)}</Link></td>
                    <td className="tabular py-1.5 text-right text-muted">{euro(p.salary_net_eur)}</td>
                    <td className="tabular py-1.5 text-right">{st.goals + st.assists}</td>
                    <td className="tabular py-1.5 text-right font-bold">{ga.toFixed(2)}</td>
                    <td className="tabular py-1.5 text-right">{num(Math.round(min))}′</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }} />
      <p className="mt-3 text-xs text-muted">연봉은 Calcio e Finanza 보도 기준 <b>추정치</b>(세후, 보너스 제외)예요. {MIN_MINUTES}분 이상 뛴 선수만.</p>
    </Card>
  );
}

/** 선수 상세 페이지용: 선발/교체, 최근 5경기 출전시간, 출전 시 팀 성적, 온/오프 */
export function PlayerMetricsCard({ player, matches, pms, events, countdown }: {
  player: Pick<SquadPlayer, "id" | "name" | "name_ko" | "statsByComp" | "total">; matches: Match[]; pms: SeasonPlayerMatch[]; events: SeasonEvent[]; countdown: string[];
}) {
  const recent = recentMinutes(player.id, matches, pms);
  return (
    <Card title="선수 지표" scope={<ScopeChip />} action={<Link href={`/compare?a=${player.id}`} className="text-xs font-semibold text-red-ink hover:underline">다른 선수와 비교 →</Link>}>
      <ByScope render={(s) => {
        const share = startShare(s === "SA" ? player.statsByComp.SA : player.total);
        const i = playerImpact(player.id, finishedIn(matches, s), pms, events);
        return (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted">선발 / 교체</p>
              {share ? (
                <>
                  <p className="mt-1 font-display text-2xl">{share.starts} <span className="text-muted">/ {share.subs}</span></p>
                  <div className="mt-1.5 flex h-2 gap-[2px] overflow-hidden rounded-sm" aria-hidden>
                    <div className="bg-red" style={{ width: `${share.pct}%` }} /><div className="flex-1 bg-[#e8e8e8]" />
                  </div>
                  <p className="mt-1 text-xs text-muted">선발 비율 {share.pct}%</p>
                </>
              ) : <p className="mt-1 text-sm text-muted">출장 없음</p>}
            </div>
            <div>
              <p className="text-xs text-muted">출전 시 팀 성적</p>
              {i.games ? (
                <>
                  <p className="mt-1 font-display text-2xl">{winPct(i.record)}% <span className="font-sans text-sm text-muted">승률</span></p>
                  <p className="text-xs text-muted">{i.games}경기 {i.record.w}승 {i.record.d}무 {i.record.l}패 · 경기당 승점 {ppg(i.record).toFixed(2)}</p>
                </>
              ) : <p className="mt-1 text-sm text-muted">기록 없음</p>}
            </div>
            <div className={i.small ? "opacity-60" : ""}>
              <p className="text-xs text-muted">90분당 팀 득실차</p>
              <p className="mt-1 font-display text-2xl">{signed(i.onPer90)} <span className="font-sans text-sm text-muted">뛸 때</span></p>
              <p className="text-xs text-muted">안 뛸 때 {signed(i.offPer90)} · 뛸 때 {i.on.gf}득 {i.on.ga}실{i.small ? ` · ${MIN_MINUTES}분 미만이라 참고만` : ""}</p>
            </div>
          </div>
        );
      }} />
      <div className="mt-4 border-t border-line pt-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs text-muted">최근 5경기 출전시간 <ScopeChip fixed="ALL" /></p>
        <div className="flex items-end gap-2" role="img" aria-label={`최근 5경기 출전시간 ${recent.map((r) => `${r.match.opponent_name} ${r.minutes}분`).join(", ")}`}>
          {recent.map((r) => (
            <div key={r.match.id} className="flex flex-1 flex-col items-center gap-1" title={`${r.match.opponent_name} · ${r.minutes}분`}>
              <span className="tabular text-[11px] font-bold">{r.minutes || ""}</span>
              <div className="flex h-14 w-full max-w-8 items-end">
                <div className={`w-full rounded-t-[4px] ${r.minutes ? "bg-red" : "bg-line"}`} style={{ height: `${Math.max(4, (r.minutes / 90) * 100)}%` }} />
              </div>
              <span className="max-w-full truncate text-[10px] text-muted">{r.match.opponent_name}</span>
            </div>
          ))}
        </div>
      </div>
      {countdown.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {countdown.map((c) => <li key={c} className="rounded-full bg-red-soft px-3 py-1 text-xs font-semibold text-red-ink">🎯 {c}</li>)}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">90분당 슈팅·유효 슈팅 비율·골 전환율은 선수별 슈팅 데이터가 없어 계산하지 못해요.</p>
    </Card>
  );
}
