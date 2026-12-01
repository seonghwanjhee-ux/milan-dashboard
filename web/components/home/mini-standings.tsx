import Link from "next/link";
import type { CupStandings, Standings, Team } from "@/lib/data";
import { MILAN_FD_ID } from "@/lib/data";
import { TeamCrest } from "@/components/brand";

type Row = Standings["table"][number];

/** 1~4위(챔스) + 밀란 앞뒤 2팀 + 강등 경계(17·18위). 끊긴 곳은 null로 표시 */
export function pickRows(table: Row[], milanPos: number | null): (Row | null)[] {
  const want = new Set<number>([1, 2, 3, 4, 17, 18]);
  if (milanPos) for (let p = milanPos - 2; p <= milanPos + 2; p++) want.add(p);
  const rows = table.filter((r) => want.has(r.position));
  const out: (Row | null)[] = [];
  rows.forEach((r, i) => {
    if (i > 0 && r.position - rows[i - 1].position > 1) out.push(null);
    out.push(r);
  });
  return out;
}

/** 홈 전광판 아래: 요약 순위표 + 유로파리그 한 줄 */
export function MiniStandings({ standings, teams, el }: { standings: Standings; teams: Record<number, Team>; el: CupStandings }) {
  const milan = standings.milan;
  const t = standings.table;
  const at = (pos: number) => t.find((r) => r.position === pos);
  const leader = t[0];
  const rows = pickRows(t, milan?.position ?? null);
  const elMilan = el.table.find((r) => r.team_name === "Milan" || r.team_name === "AC Milan");
  const el8 = el.table.find((r) => r.position === 8);
  const el25 = el.table.find((r) => r.position === 25);
  const totalRounds = (t.length - 1) * 2;

  return (
    <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
      <div className="rounded-lg border border-line bg-surface px-5 py-[18px]">
        <div className="mb-2 flex items-baseline justify-between">
          <p className="text-[13px] text-muted">세리에A 순위 (요약)</p>
          <Link href="/matches#standings" className="font-label text-[15px] font-semibold text-muted hover:text-ink">전체 순위 →</Link>
        </div>
        <table className="tabular w-full text-[13px]">
          <thead>
            <tr className="text-right text-xs text-muted">
              <th className="w-6 py-1 text-left font-medium">#</th><th className="py-1 text-left font-medium">팀</th>
              <th className="py-1 font-medium">경기</th><th className="py-1 font-medium">득실</th><th className="py-1 font-medium">승점</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => r === null ? (
              <tr key={`gap-${i}`} aria-hidden><td colSpan={5} className="py-0.5 text-center text-xs leading-none text-faint">⋯</td></tr>
            ) : (
              <tr key={r.team_fd_id} className={`border-t border-line text-right ${r.team_fd_id === MILAN_FD_ID ? "bg-red-soft font-bold" : ""}`}>
                <td className="py-1.5 text-left text-muted">{r.position}</td>
                <td className="py-1.5 text-left">
                  <span className="flex items-center gap-2"><TeamCrest team={teams[r.team_fd_id]} size={16} /><span className="truncate">{r.team_name}</span></span>
                </td>
                <td className="py-1.5">{r.played}</td>
                <td className="py-1.5">{r.goals_for - r.goals_against > 0 ? "+" : ""}{r.goals_for - r.goals_against}</td>
                <td className="py-1.5 font-bold">{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3">
        {milan && leader && (
          <div className="rounded-lg border border-line bg-surface px-5 py-[18px]">
            <p className="text-[13px] text-muted">승점 차 · 남은 {Math.max(0, totalRounds - milan.played)}경기</p>
            <dl className="mt-2 grid grid-cols-2 gap-3">
              {milan.position === 1
                ? <Gap label="2위와" diff={milan.points - (at(2)?.points ?? milan.points)} />
                : <Gap label="1위와" diff={milan.points - leader.points} />}
              {milan.position <= 4
                ? <Gap label="챔스권 밖(5위)과" diff={milan.points - (at(5)?.points ?? milan.points)} />
                : <Gap label="챔스권(4위)과" diff={milan.points - (at(4)?.points ?? milan.points)} />}
            </dl>
          </div>
        )}
        {elMilan && (
          <div className="rounded-lg border border-line bg-surface px-5 py-[18px]">
            <p className="text-[13px] text-muted">유로파리그 리그 페이즈</p>
            <p className="mt-1 font-display text-[40px] leading-none">{elMilan.position}<span className="text-lg text-muted"> 위 · {elMilan.points}점</span></p>
            <p className="mt-1.5 text-[13px] text-muted">
              {elMilan.position <= 8 ? "16강 직행권" : el8 && `16강 직행(8위)과 ${el8.points - elMilan.points}점 차`}
              {el25 && elMilan.position <= 24 && ` · 탈락권(25위)과 ${elMilan.points - el25.points}점 차`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** 밀란 기준 승점 차: 앞서면 +, 뒤지면 − */
function Gap({ label, diff }: { label: string; diff: number }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`font-display text-[32px] leading-none ${diff > 0 ? "text-good" : diff < 0 ? "text-red-ink" : ""}`}>
        {diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "0"}
      </dd>
    </div>
  );
}
