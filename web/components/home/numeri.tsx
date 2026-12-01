import Link from "next/link";
import type { SquadPlayer } from "@/lib/data";
import { countdowns, MIN_GAMES, SCOPES, type Insight } from "@/lib/metrics";
import { ScopeChip } from "@/components/scope-chip";
import { SectionLabel } from "@/components/ui";

/**
 * NUMERI: 데이터로 만든 한 줄 인사이트(하루 1~2개, 날짜로 돌아가며) + 기록 달성 카운트다운.
 * 인사이트는 표본 MIN_GAMES경기 이상일 때만 만들어진다 (lib/metrics.ts insights()).
 */
export function Numeri({ insights, squad, today }: { insights: Insight[]; squad: SquadPlayer[]; today: number }) {
  const picks = (scope: "SA" | "ALL") => {
    const list = insights.filter((i) => i.scope === scope);
    if (!list.length) return [];
    const a = today % list.length, b = (today + 1) % list.length;
    return a === b ? [list[a]] : [list[a], list[b]];
  };
  const cds = countdowns(squad).slice(0, 4);
  if (!insights.length && !cds.length) return null;
  return (
    <section id="numeri" className="flex flex-col gap-[18px]">
      <SectionLabel title="NUMERI" ko="오늘의 기록" scope={<ScopeChip />} sub={`데이터에서 자동으로 고른 문장 · ${MIN_GAMES}경기 이상만`} />
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="rounded-lg border border-line bg-surface px-5 py-4">
          {SCOPES.map((s) => (
            <ul key={s} className={`flex flex-col gap-2.5 ${s === "SA" ? "scope-sa" : "scope-all"}`}>
              {picks(s).map((i) => (
                <li key={i.text} className="flex gap-2.5 text-[15px] leading-snug">
                  <span aria-hidden className="mt-0.5 font-display text-red-ink">“</span>
                  <span>{i.text}</span>
                </li>
              ))}
              {picks(s).length === 0 && <li className="text-sm text-muted">아직 문장을 만들 만큼 경기가 쌓이지 않았어요.</li>}
            </ul>
          ))}
          <Link href="/stats" className="mt-3 inline-block text-xs font-semibold text-muted hover:text-ink">지표 더 보기 →</Link>
        </div>
        {cds.length > 0 && (
          <ul className="flex flex-col gap-2 rounded-lg border border-line bg-surface px-5 py-4" aria-label="기록 달성 카운트다운">
            <li className="flex items-center gap-1.5 text-xs text-muted">기록까지 얼마 남았나 <ScopeChip fixed="ALL" /></li>
            {cds.map((c) => (
              <li key={c.text}>
                <Link href={`/players/${c.player.id}`} className="flex items-center gap-2 text-sm hover:text-red-ink">
                  <span aria-hidden>🎯</span>{c.text}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
