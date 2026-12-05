"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useScope } from "@/components/scope";
import type { SeasonStats, SquadPlayer } from "@/lib/data";
import { COMP_COLOR, sortComps } from "@/lib/competitions";
import { euro, num, plainDate, weeklyGbp } from "@/lib/format";
import { COMPETITION, POSITION, POSITION_GROUP } from "@/lib/labels";
import { playerStatus } from "@/lib/status";
import { CompSplitBar } from "@/components/charts/comp-split-bar";
import { PlayerAvatar } from "@/components/brand";
import { Badge } from "@/components/ui";

type SortKey = "position" | "apps" | "minutes" | "goals" | "assists" | "xg" | "value" | "salary" | "contract";
const GROUP_ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 } as const;
const FILTERS = ["ALL", "GK", "DF", "MF", "FW"] as const;
const TOTAL = "TOTAL";
// 숫자 칸은 큰 값부터, 순서·날짜는 작은 값부터
const ASC_FIRST: SortKey[] = ["position", "contract"];

function statsFor(p: SquadPlayer, comp: string): SeasonStats | null {
  return comp === TOTAL ? p.total : p.statsByComp[comp] ?? null;
}

function sorter(key: SortKey, comp: string): (p: SquadPlayer) => number | string {
  const s = (p: SquadPlayer) => statsFor(p, comp);
  switch (key) {
    case "position": return (p) => (p.position_group ? GROUP_ORDER[p.position_group] : 9) * 1000 + (p.shirt_number ?? 999);
    case "apps": return (p) => (s(p)?.appearances ?? -1) * 10000 + (s(p)?.minutes ?? 0);
    case "minutes": return (p) => s(p)?.minutes ?? -1;
    case "goals": return (p) => (s(p)?.goals ?? -1) * 1000 + (s(p)?.assists ?? 0);
    case "assists": return (p) => (s(p)?.assists ?? -1) * 1000 + (s(p)?.goals ?? 0);
    case "xg": return (p) => p.xg?.xg ?? -1;
    case "value": return (p) => p.market_value_eur ?? -1;
    case "salary": return (p) => p.salary_net_eur ?? -1;
    case "contract": return (p) => p.contract_until ?? "9999";
  }
}

function SortHeader({ k, sort, onToggle, children, className = "" }: {
  k: SortKey; sort: { key: SortKey; asc: boolean }; onToggle: (k: SortKey) => void;
  children: React.ReactNode; className?: string;
}) {
  const active = sort.key === k;
  return (
    <th className={`px-3 py-2 font-medium ${className}`} aria-sort={active ? (sort.asc ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onToggle(k)} className={`inline-flex items-center gap-1 hover:text-ink ${active ? "text-ink" : ""}`}>
        {children}
        <span className="text-[10px]">{active ? (sort.asc ? "▲" : "▼") : ""}</span>
      </button>
    </th>
  );
}

export function SquadTable({ players, minutesAsOf, eurToGbp }: { players: SquadPlayer[]; minutesAsOf?: string | null; eurToGbp?: number | null }) {
  const comps = useMemo(() => sortComps([...new Set(players.flatMap((p) => Object.keys(p.statsByComp)))]), [players]);
  // 총계·세리에A 탭은 사이트 전체 기록 범위 설정(홈·통계의 토글)과 같은 값. 유로파·코파는 이 표에서만
  const [scope, setScope] = useScope();
  const [other, setOther] = useState<string | null>(null);
  const comp = other ?? (scope === "SA" ? "SA" : TOTAL);
  const setComp = (c: string) => {
    if (c === TOTAL || c === "SA") { setScope(c === "SA" ? "SA" : "ALL"); setOther(null); } else setOther(c);
  };
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "position", asc: true });
  const showXg = comp === "SA";
  const hasXg = players.some((p) => p.xg?.xg != null);

  const rows = useMemo(() => {
    const list = filter === "ALL" ? players : players.filter((p) => p.position_group === filter);
    const f = sorter(sort.key === "xg" && !showXg ? "position" : sort.key, comp);
    return [...list].sort((a, b) => {
      const va = f(a), vb = f(b);
      const c = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return sort.asc ? c : -c;
    });
  }, [players, filter, sort, comp, showXg]);

  function toggle(key: SortKey) {
    setSort((s) => (s.key === key ? { key, asc: !s.asc } : { key, asc: ASC_FIRST.includes(key) }));
  }
  const th = { sort, onToggle: toggle };

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="inline-flex w-fit flex-wrap rounded-lg border border-line bg-surface-2 p-0.5" role="tablist" aria-label="대회">
          {[TOTAL, ...comps].map((c) => (
            <button key={c} type="button" role="tab" aria-selected={comp === c} onClick={() => setComp(c)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-sm max-sm:min-h-11 ${comp === c ? "bg-paper font-semibold text-paper-ink" : "text-muted hover:text-ink"}`}>
              {c !== TOTAL && <span className="h-2 w-2 rounded-sm" style={{ background: COMP_COLOR[c] }} />}
              {c === TOTAL ? "전 대회" : COMPETITION[c] ?? c}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="포지션 필터">
          {FILTERS.map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
              className={`max-sm:min-h-11 rounded-md border px-2.5 py-1 text-sm ${filter === f ? "border-red bg-red text-white" : "border-line bg-surface text-muted hover:text-ink"}`}>
              {f === "ALL" ? "전체" : POSITION_GROUP[f]}
              <span className="ml-1 text-xs opacity-60">{f === "ALL" ? players.length : players.filter((p) => p.position_group === f).length}</span>
            </button>
          ))}
        </div>
      </div>

      <p aria-hidden className="text-[11px] text-faint sm:hidden">옆으로 밀어 더 보기 →</p>
      <div className="-mx-4 overflow-x-auto sm:mx-0">
        <table className="w-full min-w-[940px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <SortHeader {...th} k="position" className="sticky left-0 bg-surface">선수</SortHeader>
              <SortHeader {...th} k="apps" className="text-right">출장</SortHeader>
              <SortHeader {...th} k="minutes" className="text-right">출전시간</SortHeader>
              <SortHeader {...th} k="goals" className="text-right">골 / 도움</SortHeader>
              {showXg && <SortHeader {...th} k="xg" className="text-right">xG / xA</SortHeader>}
              <SortHeader {...th} k="value" className="text-right">시장가치</SortHeader>
              <SortHeader {...th} k="salary" className="text-right">연봉(세후)</SortHeader>
              <SortHeader {...th} k="contract">계약 만료</SortHeader>
              <th className="px-3 py-2 font-medium">상태</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const st = playerStatus(p);
              const s = statsFor(p, comp);
              return (
                <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="sticky left-0 bg-surface px-3 py-2">
                    <Link href={`/players/${p.id}`} className="group flex items-center gap-2.5">
                      <PlayerAvatar name={p.name} size={32} photo={p.photo} shirt={p.shirt_number} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium group-hover:text-red-ink">
                          <span className="tabular mr-1.5 text-xs text-muted">{p.shirt_number ?? "-"}</span>
                          {p.name_ko ?? p.name}
                        </span>
                        <span className="block text-xs text-muted">{p.position ? POSITION[p.position] ?? p.position : "—"}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="tabular px-3 py-2 text-right">{s ? num(s.appearances) : "—"}</td>
                  <td className="tabular px-3 py-2 text-right">
                    {s ? `${num(s.minutes)}′` : "—"}
                    {comp === TOTAL && s && s.minutes > 0 && (
                      <div className="ml-auto mt-1 w-20">
                        <CompSplitBar parts={Object.entries(p.statsByComp).map(([code, x]) => ({ code, value: x.minutes }))} />
                      </div>
                    )}
                  </td>
                  <td className="tabular px-3 py-2 text-right">{s ? `${s.goals} / ${s.assists}` : "—"}</td>
                  {showXg && <td className="tabular px-3 py-2 text-right text-muted">{p.xg?.xg != null ? `${num(p.xg.xg, 2)} / ${num(p.xg.xa, 2)}` : "—"}</td>}
                  <td className="tabular px-3 py-2 text-right font-medium">{euro(p.market_value_eur)}</td>
                  <td className="tabular px-3 py-2 text-right text-ink-2">
                    {euro(p.salary_net_eur)}
                    {p.salary_gross_eur != null && eurToGbp && <span className="block text-[11px] text-muted" title="PL식: 세전 연봉 ÷ 52주, 파운드 환산">주급 {weeklyGbp(p.salary_gross_eur, eurToGbp)}</span>}
                  </td>
                  <td className="tabular px-3 py-2">{plainDate(p.contract_until)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {st.detail && <span className="ml-1.5 text-xs text-muted">{st.detail}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        {comp === TOTAL
          ? <>전 대회 = {comps.map((c) => COMPETITION[c] ?? c).join(" + ")} · 막대 = 대회별 출전시간</>
          : <>{COMPETITION[comp] ?? comp}만</>}
        {" "}· 출장·골·도움·카드: 위키백과 · 출전시간·시장가치·계약: Transfermarkt{minutesAsOf ? ` (${minutesAsOf}, 갱신 멈춤)` : ""}
        {" "}· 연봉: Calcio e Finanza 추정치(세후) · 주급: 세전 ÷ 52주, ECB 환율
        {showXg && !hasXg && " · xG 잠시 중단"}
        {!showXg && " · xG는 세리에A 탭만"}
      </p>
    </div>
  );
}
