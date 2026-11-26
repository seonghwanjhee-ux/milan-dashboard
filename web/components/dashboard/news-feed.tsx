"use client";

import Link from "next/link";
import { useState } from "react";
import type { NewsItem } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { CREDIBILITY, TOPIC } from "@/lib/labels";
import { Badge, Empty } from "@/components/ui";

const TOPICS = ["all", "official", "transfer", "injury", "match", "interview"] as const;
const CREDS = ["all", "official", "reliable", "rumor"] as const;
/** 기본으로 보여줄 최소 중요도 (1 클릭 유도 ~ 5 공식 영입·장기 부상) */
const MIN_IMPORTANCE = 3;

export function NewsFeed({ items, limit, compact = false }: { items: NewsItem[]; limit?: number; compact?: boolean }) {
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("all");
  const [cred, setCred] = useState<(typeof CREDS)[number]>("all");
  const [showAll, setShowAll] = useState(false);

  if (items.length === 0) {
    return (
      <Empty title="아직 수집된 뉴스가 없습니다">
        12분마다 공식·공신력 있는 기자 위주로 수집해 한국어로 요약합니다. 기사 전문은 저장하지 않고 요약과 원문 링크만 보여줍니다.
      </Empty>
    );
  }

  const important = items.filter((n) => (n.importance ?? 3) >= MIN_IMPORTANCE);
  const pool = showAll ? items : important;
  const shown = pool
    .filter((n) => topic === "all" || n.topics.includes(topic))
    .filter((n) => cred === "all" || n.credibility === cred)
    .slice(0, limit);

  return (
    <div>
      {!compact && (
        <div className="mb-3 flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="주제 필터">
            {TOPICS.map((t) => (
              <button key={t} type="button" onClick={() => setTopic(t)} aria-pressed={topic === t}
                className={`rounded-md border px-2.5 py-1 text-xs ${topic === t ? "border-black bg-black text-white" : "border-line text-muted hover:text-ink"}`}>
                {t === "all" ? "전체 주제" : TOPIC[t]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="신뢰도 필터">
            {CREDS.map((c) => (
              <button key={c} type="button" onClick={() => setCred(c)} aria-pressed={cred === c}
                className={`rounded-md border px-2.5 py-1 text-xs ${cred === c ? "border-black bg-black text-white" : "border-line text-muted hover:text-ink"}`}>
                {c === "all" ? "모든 신뢰도" : CREDIBILITY[c].label}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              사소한 소식도 보기 ({items.length - important.length})
            </label>
          </div>
        </div>
      )}
      {shown.length === 0 ? <Empty title="조건에 맞는 기사가 없습니다" /> : (
        <ul className="divide-y divide-line">
          {shown.map((n) => {
            const c = CREDIBILITY[n.credibility];
            return (
              <li key={n.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <Badge tone={c.tone}>{c.label}</Badge>
                  {n.topics.filter((t) => t !== "other").map((t) => <Badge key={t}>{TOPIC[t] ?? t}</Badge>)}
                  {n.cited_reporter && <span className="font-medium text-ink">{n.cited_reporter}</span>}
                  <span>{n.cited_reporter ? `· ${n.source_name}` : n.source_name}</span>
                  <span className="tabular">· {kstDateTime(n.published_at)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed">{n.summary_ko}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <a href={n.url} target="_blank" rel="noreferrer" className="font-medium text-red-ink hover:underline">
                    원문 ↗
                  </a>
                  {n.related.length > 0 && (
                    <details className="text-muted">
                      <summary className="cursor-pointer hover:text-ink">같은 소식 {n.related.length}곳</summary>
                      <ul className="mt-1 space-y-0.5">
                        {n.related.map((r) => (
                          <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">{r.source_name} ↗</a></li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {n.players.map((p) => (
                    <Link key={p.id} href={`/players/${p.id}`} className="text-muted hover:text-ink">#{p.name_ko ?? p.name}</Link>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
