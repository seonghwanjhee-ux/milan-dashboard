"use client";

import { useEffect, useState } from "react";
import { sb } from "@/lib/auth";
import { ThreadView, type ThreadKind } from "./thread";

type T = { kind: ThreadKind; title: string; opens_at: string | null; closes_at: string | null; comment_count: number };
const LABEL: Partial<Record<ThreadKind, string>> = { match_preview: "프리뷰", match_live: "라이브", match_review: "리뷰", match_stats: "경기 이야기" };

/**
 * 경기 스레드 탭: 킥오프 48시간 전에 프리뷰·라이브·리뷰가 자동으로 생긴다.
 * 이 기능 전에 끝난 경기처럼 경기 스레드가 없으면 '경기 이야기' 스레드 하나로.
 * 기본 탭: 경기 중이면 라이브, 끝났으면 리뷰, 그 전엔 프리뷰.
 */
export function MatchTalk({ matchId, title }: { matchId: number; title: string }) {
  const [threads, setThreads] = useState<T[] | null>(null);
  const [tab, setTab] = useState<ThreadKind | null>(null);
  const key = `match:${matchId}`;
  useEffect(() => {
    sb().from("threads").select("kind,title,opens_at,closes_at,comment_count").eq("target_key", key)
      .in("kind", ["match_preview", "match_live", "match_review"]).then(({ data }) => {
        const list = ((data as T[]) ?? []).sort((a, b) => Object.keys(LABEL).indexOf(a.kind) - Object.keys(LABEL).indexOf(b.kind));
        setThreads(list);
        const now = Date.now();
        const open = (t: T) => (!t.opens_at || now >= new Date(t.opens_at).getTime()) && (!t.closes_at || now <= new Date(t.closes_at).getTime());
        const live = list.find((t) => t.kind === "match_live" && open(t));
        const review = list.find((t) => t.kind === "match_review" && open(t));
        setTab(live?.kind ?? review?.kind ?? list[0]?.kind ?? "match_stats");
      });
  }, [key]);
  if (!threads || !tab) return <p className="text-sm text-muted">불러오는 중…</p>;
  const tabs: ThreadKind[] = threads.length ? threads.map((t) => t.kind) : ["match_stats"];
  return (
    <div className="flex flex-col gap-4">
      {tabs.length > 1 && (
        <div role="tablist" aria-label="경기 스레드" className="inline-flex w-fit rounded-lg border border-line bg-surface-2 p-0.5">
          {tabs.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`min-h-9 max-sm:min-h-11 rounded-md px-3 text-sm ${tab === k ? "bg-paper font-semibold text-paper-ink" : "text-muted hover:text-ink"}`}>
              {LABEL[k]} <span className="tabular text-xs opacity-70">{threads.find((t) => t.kind === k)?.comment_count ?? 0}</span>
            </button>
          ))}
        </div>
      )}
      <ThreadView key={tab} kind={tab} targetKey={key} title={`${title} ${LABEL[tab]}`} live={tab === "match_live"} />
    </div>
  );
}
