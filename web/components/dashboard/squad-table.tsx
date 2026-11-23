"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SquadPlayer } from "@/lib/data";
import { euro, num, plainDate } from "@/lib/format";
import { POSITION, POSITION_GROUP } from "@/lib/labels";
import { playerStatus } from "@/lib/status";
import { PlayerAvatar } from "@/components/brand";
import { Badge } from "@/components/ui";

type SortKey = "position" | "minutes" | "goals" | "assists" | "xg" | "value" | "contract";
const GROUP_ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 } as const;
const FILTERS = ["ALL", "GK", "DF", "MF", "FW"] as const;

const sorters: Record<SortKey, (p: SquadPlayer) => number | string> = {
  position: (p) => (p.position_group ? GROUP_ORDER[p.position_group] : 9) * 1000 + (p.shirt_number ?? 999),
  minutes: (p) => p.stats?.minutes ?? -1,
  goals: (p) => (p.stats?.goals ?? -1) * 1000 + (p.stats?.assists ?? 0),
  assists: (p) => (p.stats?.assists ?? -1) * 1000 + (p.stats?.goals ?? 0),
  xg: (p) => p.xg?.xg ?? -1,
  value: (p) => p.market_value_eur ?? -1,
  contract: (p) => p.contract_until ?? "9999",
};
// 숫자 칸은 큰 값부터, 순서·날짜는 작은 값부터
const ASC_FIRST: SortKey[] = ["position", "contract"];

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

export function SquadTable({ players }: { players: SquadPlayer[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "position", asc: true });
  const hasXg = players.some((p) => p.xg?.xg != null);

  const rows = useMemo(() => {
    const list = filter === "ALL" ? players : players.filter((p) => p.position_group === filter);
    const f = sorters[sort.key];
    return [...list].sort((a, b) => {
      const va = f(a), vb = f(b);
      const c = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return sort.asc ? c : -c;
    });
  }, [players, filter, sort]);

  function toggle(key: SortKey) {
    setSort((s) => (s.key === key ? { key, asc: !s.asc } : { key, asc: ASC_FIRST.includes(key) }));
  }
  const th = { sort, onToggle: toggle };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="포지션 필터">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
            className={`rounded-md border px-3 py-1 text-sm ${filter === f ? "border-black bg-black text-white" : "border-line bg-surface text-muted hover:text-ink"}`}>
            {f === "ALL" ? "전체" : POSITION_GROUP[f]}
            <span className="ml-1 text-xs opacity-60">{f === "ALL" ? players.length : players.filter((p) => p.position_group === f).length}</span>
          </button>
        ))}
      </div>

      <div className="-mx-4 overflow-x-auto sm:mx-0">
        <table className="w-full min-w-[820px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <SortHeader {...th} k="position" className="sticky left-0 bg-surface">선수</SortHeader>
              <SortHeader {...th} k="minutes" className="text-right">출전시간</SortHeader>
              <SortHeader {...th} k="goals" className="text-right">골 / 도움</SortHeader>
              <SortHeader {...th} k="xg" className="text-right">xG / xA</SortHeader>
              <SortHeader {...th} k="value" className="text-right">시장가치</SortHeader>
              <SortHeader {...th} k="contract">계약 만료</SortHeader>
              <th className="px-3 py-2 font-medium">상태</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const st = playerStatus(p);
              return (
                <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="sticky left-0 bg-surface px-3 py-2">
                    <Link href={`/players/${p.id}`} className="group flex items-center gap-2.5">
                      <PlayerAvatar name={p.name} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium group-hover:text-red-ink">
                          <span className="tabular mr-1.5 text-xs text-muted">{p.shirt_number ?? "-"}</span>
                          {p.name_ko ?? p.name}
                        </span>
                        <span className="block text-xs text-muted">{p.position ? POSITION[p.position] ?? p.position : "—"}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="tabular px-3 py-2 text-right">{p.stats ? `${num(p.stats.minutes)}′` : "—"}</td>
                  <td className="tabular px-3 py-2 text-right">{p.stats ? `${p.stats.goals} / ${p.stats.assists}` : "—"}</td>
                  <td className="tabular px-3 py-2 text-right text-muted">{p.xg?.xg != null ? `${num(p.xg.xg, 2)} / ${num(p.xg.xa, 2)}` : "—"}</td>
                  <td className="tabular px-3 py-2 text-right font-medium">{euro(p.market_value_eur)}</td>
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
      <p className="mt-3 text-xs text-muted">
        출전시간·골·도움은 세리에A 기준 (Transfermarkt).{!hasXg && " xG·xA는 Understat 복구 후 표시됩니다."}
      </p>
    </div>
  );
}
