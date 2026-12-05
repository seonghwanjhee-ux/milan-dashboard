"use client";

import { useState } from "react";
import type { Lineup } from "@/lib/data";
import { shortFormation } from "@/lib/format";
import { LineupSource, Pitch } from "@/components/lineup/pitch";
import { InlineComments } from "@/components/community/comment-badge";

/** 예상 라인업이 매체마다 다를 때 고르는 탭 (매체 · 포메이션) */
export function OutletTabs({ lineups, index, onPick }: { lineups: Lineup[]; index: number; onPick: (i: number) => void }) {
  if (lineups.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="예상 라인업 매체">
      {lineups.map((l, i) => (
        <button key={l.outlet ?? i} type="button" role="tab" aria-selected={i === index} onClick={() => onPick(i)}
          className={`min-h-9 rounded px-2.5 text-xs font-semibold ${i === index ? "bg-red text-white" : "border border-line-2 text-muted hover:text-ink"}`}>
          {l.outlet ?? l.source_name} <span className="tabular font-normal opacity-80">{shortFormation(l.formation)}</span>
        </button>
      ))}
    </div>
  );
}

/** 예상 라인업 댓글 (경기마다 하나, 매체 탭과 상관없이 같은 스레드) */
export function LineupComments({ matchId, title }: { matchId: number; title: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InlineComments kind="lineup" targetKey={`lineup:${matchId}`} title={title}
        className="border-line-2 text-muted hover:border-red hover:text-ink" />
    </div>
  );
}

/** 경기 페이지: 라인업 그림 + 출처 (예상이 여러 매체면 탭) */
export function LineupPicker({ lineups, matchId, title }: { lineups: Lineup[]; matchId?: number; title?: string }) {
  const [i, setI] = useState(0);
  const lineup = lineups[Math.min(i, lineups.length - 1)];
  return (
    <div className="flex flex-col gap-2">
      <div className="mx-auto w-full max-w-[380px]"><OutletTabs lineups={lineups} index={i} onPick={setI} /></div>
      <Pitch lineup={lineup} />
      <div className="mx-auto max-w-[380px]"><LineupSource lineup={lineup} /></div>
      {matchId && lineup.kind === "predicted" && (
        <div className="mx-auto w-full max-w-[380px]"><LineupComments matchId={matchId} title={title ?? "예상 라인업"} /></div>
      )}
    </div>
  );
}
