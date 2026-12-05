"use client";

import Link from "next/link";
import { useState } from "react";
import type { Lineup, Match } from "@/lib/data";
import { kstDateTime, shortFormation } from "@/lib/format";
import { COMPETITION, roundLabel } from "@/lib/labels";
import { LineupSource, Pitch } from "@/components/lineup/pitch";
import { LineupComments, OutletTabs } from "@/components/lineup/picker";
import { SectionLabel } from "@/components/ui";

/** 위(공격)부터 줄 이름. 마지막 줄은 늘 골키퍼 */
const LINE_NAMES = ["공격", "2선", "중원", "3선", "수비"];

/** 다음 경기 예상 선발(매체마다 탭). 아직 예상 기사가 없으면 지난 경기 실제 선발 */
export function Formazione({ lineups, match }: { lineups: Lineup[]; match: Match }) {
  const [pick, setPick] = useState(0);
  const lineup = lineups[Math.min(pick, lineups.length - 1)];
  const predicted = lineup.kind === "predicted";
  // 높이(y)가 비슷한 선수끼리 한 줄로, 위(공격)부터. 줄 안에서는 왼쪽부터
  const bands = [...new Set(lineup.players.map((p) => Math.round(p.y / 6)))].sort((a, b) => a - b);
  const rows = bands.map((band) => lineup.players.filter((p) => Math.round(p.y / 6) === band).sort((a, b) => a.x - b.x));
  const outfield = rows.length - 1;
  const lineName = (i: number) => (i === outfield ? "GK" : i === outfield - 1 ? "수비" : LINE_NAMES[Math.min(i, LINE_NAMES.length - 2)]);

  return (
    <section id="formazione" className="flex flex-col gap-[18px]">
      <SectionLabel title={predicted ? "FORMAZIONE PROBABILE" : "ULTIMA FORMAZIONE"} ko={predicted ? "예상 라인업" : "지난 경기 선발"} tone="red"
        sub={predicted ? "다음 경기 예상 선발 · 현지 매체" : "지난 경기 실제 선발"} />
      <div className="flex flex-wrap items-start gap-6 rounded-lg border border-line bg-surface p-5 sm:p-6">
        <Pitch lineup={lineup} className="flex-[1_1_300px]" />
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <div>
            <p className="font-label text-[17px] font-semibold text-red-ink">
              {COMPETITION[match.competition_code] ?? match.competition_name} {roundLabel(match)} · {match.is_home ? "홈" : "원정"}
            </p>
            <p className="mt-1 text-2xl font-bold">vs {match.opponent_name}</p>
            <p className="tabular mt-0.5 text-sm text-muted">
              {kstDateTime(match.kickoff_at, match.kickoff_time_tbd)}
              {!predicted && match.result && ` · ${match.milan_goals}:${match.opponent_goals}`}
            </p>
          </div>
          <OutletTabs lineups={lineups} index={pick} onPick={setPick} />
          <p className="font-display text-[52px] leading-none">{shortFormation(lineup.formation)}</p>
          <dl className="flex flex-col gap-1.5 text-sm">
            {rows.map((r, i) => (
              <div key={i} className="flex gap-3">
                <dt className="w-10 shrink-0 text-muted">{lineName(i)}</dt>
                <dd className="min-w-0">{r.map((p) => p.name_ko ?? p.name).join(" · ")}</dd>
              </div>
            ))}
          </dl>
          <LineupSource lineup={lineup} />
          {predicted && <LineupComments matchId={match.id} title={`vs ${match.opponent_name} 예상 라인업`} />}
          <Link href="/matches" className="font-label text-[15px] font-semibold text-muted hover:text-ink">지난 경기 라인업 보기 →</Link>
        </div>
      </div>
    </section>
  );
}
