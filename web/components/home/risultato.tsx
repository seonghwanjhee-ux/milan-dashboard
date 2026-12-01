import Link from "next/link";
import type { Match, Team, TeamStats } from "@/lib/data";
import { MILAN_FD_ID } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { COMPETITION, STAGE } from "@/lib/labels";
import { TeamCrest } from "@/components/brand";
import { ResultBadge, SectionLabel } from "@/components/ui";

const BARS: { key: keyof TeamStats; label: string; unit?: string }[] = [
  { key: "possession", label: "점유율", unit: "%" },
  { key: "shots", label: "슈팅" },
  { key: "corners", label: "코너킥" },
  { key: "fouls", label: "파울" },
];

/** RISULTATO: 경기 끝나고 24시간 동안 홈 맨 위에 두는 결과·리뷰 */
export function Risultato({ match: m, stats, teams }: { match: Match; stats: TeamStats | null; teams: Record<number, Team> }) {
  const milan = { name: "밀란", team: teams[MILAN_FD_ID], goals: m.milan_goals };
  const opp = { name: m.opponent_name, team: m.opponent_fd_id ? teams[m.opponent_fd_id] : null, goals: m.opponent_goals };
  const [home, away] = m.is_home ? [milan, opp] : [opp, milan];
  const round = m.matchday ? `${m.matchday}라운드` : m.stage ? STAGE[m.stage] ?? m.stage : "";
  const rows = BARS.filter((b) => stats?.[b.key]);
  return (
    <section id="risultato" className="flex flex-col gap-[18px]">
      <SectionLabel title="RISULTATO" ko="경기 결과" tone="red" sub={`${COMPETITION[m.competition_code] ?? m.competition_name} ${round} · ${kstDateTime(m.kickoff_at, false)}`} />
      <div className="grid gap-4 rounded-lg border border-line bg-surface p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:p-6">
        <div className="flex flex-col items-center gap-4">
          <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
            {[home, away].map((t, i) => (
              <div key={i} className={`flex min-w-0 flex-col items-center gap-1.5 ${i === 1 ? "order-3" : ""}`}>
                <TeamCrest team={t.team} name={t.name === "밀란" ? null : t.name} size={52} slot={{ w: 46, h: 56 }} />
                <span className="max-w-full truncate font-bold">{t.name}</span>
              </div>
            ))}
            <div className="order-2 flex flex-col items-center gap-1.5">
              <span className="font-display text-[56px] leading-none">{home.goals}:{away.goals}</span>
              <ResultBadge result={m.result} size="lg" />
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={`/matches/${m.id}`} className="inline-flex min-h-11 items-center rounded-md bg-red px-4 font-semibold text-white hover:bg-red-ink">경기 기록·라인업 →</Link>
            <Link href={`/matches/${m.id}#motm`} className="inline-flex min-h-11 items-center rounded-md border border-line-2 px-4 font-semibold hover:border-red">팬 MOTM 투표</Link>
          </div>
        </div>
        {rows.length > 0 ? (
          <ul className="flex flex-col justify-center gap-3" aria-label="팀 기록">
            {rows.map(({ key, label, unit = "" }) => {
              const [a, b] = stats![key]!;
              return (
                <li key={key}>
                  <div className="mb-1 grid grid-cols-[3rem_1fr_3rem] text-sm">
                    <span className="tabular font-bold">{a}{unit}</span>
                    <span className="text-center text-muted">{label}</span>
                    <span className="tabular text-right">{b}{unit}</span>
                  </div>
                  <div className="flex h-2 gap-[2px] overflow-hidden rounded-sm">
                    <div className="bg-red" style={{ width: `${(a / (a + b || 1)) * 100}%` }} />
                    <div className="flex-1 bg-[#e8e8e8]" />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="self-center text-center text-sm text-muted">팀 기록은 아직 없어요. 경기 기록 페이지에서 라인업과 선수 기록을 볼 수 있어요.</p>
        )}
      </div>
    </section>
  );
}
