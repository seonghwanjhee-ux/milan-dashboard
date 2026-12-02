"use client";

import { useMemo, useState } from "react";
import type { PlayerMatchRow } from "@/lib/data";
import { COMP_COLOR, sortComps } from "@/lib/competitions";
import { kstShortDate } from "@/lib/format";
import { COMPETITION, STAGE } from "@/lib/labels";
import { Empty, ResultBadge } from "@/components/ui";

const TOTAL = "TOTAL";
const PARTICIPATION: Record<string, string> = {
  "in squad": "벤치", "not in squad": "명단 제외", injured: "부상", absent: "결장",
  "played for a different team": "타 팀 소속", // 시즌 중 이적해 오기 전 경기
};

function appearance(r: PlayerMatchRow): string {
  if (r.participation !== "played") return PARTICIPATION[r.participation ?? ""] ?? r.participation ?? "—";
  // Transfermarkt는 하프타임 교체를 46분으로 적는다 (출전시간은 45분) → 숫자 대신 '하프타임'으로
  if (r.started) {
    if (!r.sub_off_minute) return "선발 풀타임";
    return r.sub_off_minute === 46 && r.minutes === 45 ? "선발 · 하프타임 교체" : `선발 · ${r.sub_off_minute}′ 교체`;
  }
  if (!r.sub_on_minute) return "교체 출전";
  return r.sub_on_minute === 46 ? "후반 시작 투입" : `${r.sub_on_minute}′ 투입`;
}

function roundOf(m: PlayerMatchRow["match"]): string {
  if (m.matchday) return `${m.matchday}R`;
  return m.stage ? STAGE[m.stage] ?? m.stage : "";
}

/** 경기별 출전시간 막대 (대회 색) + 경기별 표. 표가 막대의 값 목록 역할도 한다. */
export function MatchLog({ rows, season }: { rows: PlayerMatchRow[]; season: number }) {
  const all = useMemo(
    () => rows.filter((r) => r.match.season === season).sort((a, b) => a.match.kickoff_at.localeCompare(b.match.kickoff_at)),
    [rows, season],
  );
  const comps = useMemo(() => sortComps([...new Set(all.map((r) => r.match.competition_code))]), [all]);
  const [comp, setComp] = useState(TOTAL);
  const [hover, setHover] = useState<number | null>(null);
  const shown = comp === TOTAL ? all : all.filter((r) => r.match.competition_code === comp);

  if (all.length === 0) return <Empty title="이번 시즌 경기 기록이 아직 없습니다" />;

  const max = Math.max(90, ...shown.map((r) => r.minutes ?? 0));
  const H = 120;
  const h = hover != null ? shown[hover] : null;

  return (
    <div className="flex flex-col gap-4">
      {comps.length > 1 && (
        <div className="inline-flex w-fit flex-wrap rounded-lg border border-line bg-surface-2 p-0.5" role="tablist" aria-label="대회">
          {[TOTAL, ...comps].map((c) => (
            <button key={c} type="button" role="tab" aria-selected={comp === c} onClick={() => { setComp(c); setHover(null); }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-sm max-sm:min-h-11 ${comp === c ? "bg-paper font-semibold text-paper-ink" : "text-muted hover:text-ink"}`}>
              {c !== TOTAL && <span className="h-2 w-2 rounded-sm" style={{ background: COMP_COLOR[c] }} />}
              {c === TOTAL ? "전체" : COMPETITION[c] ?? c}
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="relative" onPointerLeave={() => setHover(null)}>
          {/* 90분 기준선 */}
          <div className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: H - (90 / max) * H }} />
          <span className="pointer-events-none absolute -top-0.5 right-0 text-[10px] text-muted" style={{ top: H - (90 / max) * H - 14 }}>90′</span>
          <div className="flex items-end gap-[2px]" style={{ height: H }} role="img"
            aria-label={`경기별 출전시간 ${shown.length}경기, 합계 ${shown.reduce((s, r) => s + (r.minutes ?? 0), 0)}분`}>
            {shown.map((r, i) => {
              const m = r.minutes ?? 0;
              return (
                <button key={r.match_id} type="button" className="flex h-full min-w-0 flex-1 items-end justify-center focus:outline-none"
                  onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  aria-label={`${kstShortDate(r.match.kickoff_at)} ${r.match.opponent_name} ${m}분`}>
                  {m > 0 ? (
                    <span className="block w-full max-w-6 rounded-t-[4px]"
                      style={{ height: `${(m / max) * 100}%`, background: COMP_COLOR[r.match.competition_code] ?? "var(--muted)", opacity: hover == null || hover === i ? 1 : 0.45 }} />
                  ) : (
                    <span className="block h-[3px] w-full max-w-6 rounded-full bg-line" />
                  )}
                </button>
              );
            })}
          </div>
          {h && hover != null && (
            <div className="pointer-events-none absolute -top-2 z-10 -translate-y-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
              style={hover / shown.length > 0.5 ? { right: `${100 - ((hover + 1) / shown.length) * 100}%` } : { left: `${(hover / shown.length) * 100}%` }}>
              <p className="tabular text-sm font-bold">{h.minutes ?? 0}′ <span className="font-normal text-muted">{appearance(h)}</span></p>
              <p className="whitespace-nowrap text-muted">
                {kstShortDate(h.match.kickoff_at)} · {COMPETITION[h.match.competition_code] ?? h.match.competition_code} · {h.match.is_home ? "홈" : "원정"} {h.match.opponent_name}
                {h.match.result ? ` ${h.match.milan_goals}:${h.match.opponent_goals}` : ""}
              </p>
            </div>
          )}
        </div>
        {comp === TOTAL && comps.length > 1 && (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {comps.map((c) => (
              <li key={c} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COMP_COLOR[c] }} />{COMPETITION[c] ?? c}
              </li>
            ))}
            <li className="flex items-center gap-1.5"><span className="h-[3px] w-2.5 rounded-full bg-line" />미출전</li>
          </ul>
        )}
      </div>

      <div className="-mx-4 max-h-[28rem] overflow-auto sm:mx-0">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="sticky top-0 bg-surface">
            <tr className="border-b border-line text-left text-xs text-muted">
              <th className="py-2 pl-3 font-medium sm:pl-0">날짜</th>
              <th className="py-2 font-medium">상대</th>
              <th className="py-2 font-medium">결과</th>
              <th className="py-2 font-medium">출전</th>
              <th className="py-2 text-right font-medium">시간</th>
              <th className="py-2 text-right font-medium">골</th>
              <th className="py-2 text-right font-medium">도움</th>
              <th className="py-2 pr-3 text-right font-medium sm:pr-0">카드</th>
            </tr>
          </thead>
          <tbody>
            {[...shown].reverse().map((r) => {
              const played = r.participation === "played";
              return (
                <tr key={r.match_id} className={`border-b border-line last:border-0 ${played ? "" : "text-muted"}`}>
                  <td className="tabular py-2 pl-3 text-xs sm:pl-0">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: COMP_COLOR[r.match.competition_code] }} />
                    {kstShortDate(r.match.kickoff_at)}{" "}
                    <span className="text-muted">{roundOf(r.match)}</span>
                  </td>
                  <td className="py-2"><span className="mr-1 text-xs text-muted">{r.match.is_home ? "홈" : "원정"}</span>{r.match.opponent_name}</td>
                  <td className="py-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="tabular">{r.match.milan_goals}:{r.match.opponent_goals}</span>
                      <ResultBadge result={r.match.result} />
                    </span>
                  </td>
                  <td className="py-2 text-xs">{appearance(r)}</td>
                  <td className="tabular py-2 text-right">{played ? `${r.minutes ?? 0}′` : "—"}</td>
                  <td className="tabular py-2 text-right">{r.goals || ""}</td>
                  <td className="tabular py-2 text-right">{r.assists || ""}</td>
                  <td className="py-2 pr-3 text-right sm:pr-0">
                    {r.yellow_cards ? <><span aria-hidden className="inline-block h-3.5 w-2.5 rounded-[2px] bg-[#f2c200] align-middle" title="경고" /><span className="sr-only">경고 {r.yellow_cards}</span></> : null}
                    {r.red_cards ? <><span aria-hidden className="ml-0.5 inline-block h-3.5 w-2.5 rounded-[2px] bg-red align-middle" title="퇴장" /><span className="sr-only">퇴장</span></> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
