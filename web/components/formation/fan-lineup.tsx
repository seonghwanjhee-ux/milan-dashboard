"use client";

import { useFanVote } from "@/lib/fan";
import { formationSlots, isFormation, type Formation } from "@/lib/formation";
import { FormationBuilder, type BuilderPlayer } from "./builder";

type Initial = { f: Formation; picks: (number | null)[] } | null;

type LineupResults = { total: number; formation: string | null; formation_votes: number | null; slots: { slot: number; player_id: number; votes: number }[] };

/** 내 포메이션 + (다음 경기가 있으면) 팬 예상 라인업 투표와 집계 */
export function FanLineupVote({ players, next, initial }: { players: BuilderPlayer[]; next?: { id: number; label: string } | null; initial?: Initial }) {
  if (!next) return <FormationBuilder players={players} initial={initial} />;
  return <WithVote players={players} next={next} initial={initial} />;
}

function WithVote({ players, next, initial }: { players: BuilderPlayer[]; next: { id: number; label: string }; initial?: Initial }) {
  const { results, mine, vote, error } = useFanVote<LineupResults, { formation: Formation; players: number[] }>("lineup", next.id);
  const byId = new Map(players.map((p) => [p.id, p]));
  const f = results?.formation && isFormation(results.formation) ? results.formation : null;
  const slots = f ? formationSlots(f) : [];

  return (
    <div className="flex flex-col gap-8">
      <FormationBuilder players={players} title={`MY XI vs ${next.label}`} initial={initial}
        onSubmit={{
          label: mine ? "팬 투표 다시 내기" : "이 선발로 팬 투표",
          run: async (form, picks) => ((await vote({ formation: form, players: picks })) ? `${next.label}전 팬 예상 라인업에 반영했어요` : "저장하지 못했어요"),
        }} />
      {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}

      <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-bold">팬들이 뽑은 선발 · vs {next.label}</h2>
        {!results || results.total === 0 || !f ? (
          <p className="text-sm text-muted">아직 투표가 없어요. 위에서 11명을 채우고 &lsquo;이 선발로 팬 투표&rsquo;를 눌러 첫 표를 내 보세요.</p>
        ) : (
          <>
            <p className="text-sm text-muted">{results.total}명 참여 · 가장 많이 고른 포메이션 <b className="text-ink">{f}</b> ({results.formation_votes}명) 안에서 자리마다 가장 많이 뽑힌 선수</p>
            <div className="relative mx-auto aspect-[68/96] w-full max-w-[340px] overflow-hidden rounded-lg border border-line-2"
              style={{ background: "repeating-linear-gradient(180deg, #16301f 0 8.33%, #1a3a25 8.33% 16.66%)" }}>
              {slots.map((s, i) => {
                const r = results.slots.find((x) => x.slot === i);
                const p = r ? byId.get(r.player_id) : undefined;
                return (
                  <div key={i} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-red font-display text-sm text-white">{p?.shirt ?? ""}</span>
                    <span className="mt-0.5 max-w-[80px] truncate rounded bg-black/75 px-1.5 text-[11px] font-bold text-white">{p?.name ?? "—"}</span>
                    {r && <span className="text-[10px] text-white/80">{Math.round((r.votes / (results.formation_votes ?? 1)) * 100)}%</span>}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
