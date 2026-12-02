import type { ReactNode } from "react";
import type { Team } from "@/lib/data";
import { TeamCrest } from "@/components/brand";

export type StandingsRow = {
  position: number; team_name: string; played: number; won: number; draw: number; lost: number;
  goals_for: number; goals_against: number; points: number; crest?: Team | null; isMilan: boolean;
};

/** 순위 구간 표시 (왼쪽 세로 막대 + 아래 범례). 색은 구간 성격에 맞춘 상태색 */
export type Zone = { from: number; to: number; label: string; color: string };

function zoneOf(pos: number, zones: Zone[]): Zone | undefined {
  return zones.find((z) => pos >= z.from && pos <= z.to);
}

export function StandingsTable({ rows, zones = [], footer }: { rows: StandingsRow[]; zones?: Zone[]; footer?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p aria-hidden className="text-[11px] text-faint sm:hidden">옆으로 밀어 더 보기 →</p>
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="tabular w-full min-w-[440px] text-[13px]">
          <thead>
            <tr className="border-b border-line text-right text-xs text-muted">
              <th className="sticky left-0 z-10 w-7 bg-surface py-2 pr-1 text-left font-medium">#</th>
              <th className="sticky left-7 z-10 bg-surface py-2 text-left font-medium">팀</th>
              <th className="py-2 font-medium" title="경기 수">경기</th>
              <th className="py-2 font-medium">승</th>
              <th className="py-2 font-medium">무</th>
              <th className="py-2 font-medium">패</th>
              <th className="py-2 font-medium" title="득점">득</th>
              <th className="py-2 font-medium" title="실점">실</th>
              <th className="py-2 font-medium" title="득실차">득실</th>
              <th className="py-2 pl-1 font-medium">승점</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const z = zoneOf(r.position, zones);
              const gd = r.goals_for - r.goals_against;
              // 고정 열은 옆으로 밀 때 뒤 칸이 비치지 않게 불투명 배경 (밀란 줄은 붉은 기운 섞어서)
              const stick = r.isMilan ? "bg-[color-mix(in_srgb,var(--red)_16%,var(--surface))]" : "bg-surface";
              return (
                <tr key={r.team_name} className={`border-b border-line text-right last:border-0 ${r.isMilan ? "bg-red-soft font-bold" : ""}`}>
                  <td className={`sticky left-0 z-10 py-1.5 pr-1 text-left text-muted ${stick}`}>
                    {z && <span aria-hidden className="absolute -left-2 bottom-1 top-1 w-[3px] rounded-full" style={{ background: z.color }} />}
                    {r.position}
                  </td>
                  <td className={`sticky left-7 z-10 max-w-[150px] py-1.5 text-left ${stick}`}>
                    <span className="flex items-center gap-2">
                      {r.crest !== undefined && <TeamCrest team={r.crest} size={18} />}
                      <span className="truncate">{r.team_name}</span>
                    </span>
                  </td>
                  <td className="py-1.5">{r.played}</td>
                  <td className="py-1.5">{r.won}</td>
                  <td className="py-1.5">{r.draw}</td>
                  <td className="py-1.5">{r.lost}</td>
                  <td className="py-1.5">{r.goals_for}</td>
                  <td className="py-1.5">{r.goals_against}</td>
                  <td className="py-1.5">{gd > 0 ? `+${gd}` : gd}</td>
                  <td className="py-1.5 pl-1 font-bold">{r.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {zones.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {zones.map((z) => (
            <li key={z.label} className="flex items-center gap-1.5">
              <span aria-hidden className="h-3 w-[3px] rounded-full" style={{ background: z.color }} />
              {z.from}~{z.to}위 {z.label}
            </li>
          ))}
        </ul>
      )}
      {footer}
    </div>
  );
}

/** 동점일 때 순위 기준 (접어 두는 설명) */
export function TiebreakRules({ title = "승점이 같으면 순위는 이렇게 정해요", children }: { title?: string; children: ReactNode }) {
  return (
    <details className="group rounded-md border border-line bg-surface-2 px-3 py-2 text-[13px]">
      <summary className="cursor-pointer list-none font-semibold text-ink-2 hover:text-ink">
        <span className="inline-block transition-transform group-open:rotate-90">▸</span> {title}
      </summary>
      <div className="mt-2 flex flex-col gap-2 leading-relaxed text-muted">{children}</div>
    </details>
  );
}
