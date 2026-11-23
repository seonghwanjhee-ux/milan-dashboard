"use client";

import Link from "next/link";
import { useState } from "react";
import type { NewsItem } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { CREDIBILITY, TOPIC } from "@/lib/labels";
import { Badge, Empty } from "@/components/ui";

const TOPICS = ["all", "transfer", "injury", "match", "interview"] as const;

export function NewsFeed({ items, limit }: { items: NewsItem[]; limit?: number }) {
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("all");
  if (items.length === 0) {
    return (
      <Empty title="뉴스 수집 준비 중">
        RSS 수집과 한국어 요약은 다음 단계에서 붙입니다. 기사 전문은 저장하지 않고 요약과 원문 링크만 보여줍니다.
      </Empty>
    );
  }
  const shown = (topic === "all" ? items : items.filter((n) => n.topics.includes(topic))).slice(0, limit);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="주제 필터">
        {TOPICS.map((t) => (
          <button key={t} type="button" onClick={() => setTopic(t)} aria-pressed={topic === t}
            className={`rounded-md border px-2.5 py-1 text-xs ${topic === t ? "border-black bg-black text-white" : "border-line text-muted hover:text-ink"}`}>
            {t === "all" ? "전체" : TOPIC[t]}
          </button>
        ))}
      </div>
      {shown.length === 0 ? <Empty title="이 주제의 기사가 없습니다" /> : (
        <ul className="divide-y divide-line">
          {shown.map((n) => {
            const cred = CREDIBILITY[n.credibility];
            return (
              <li key={n.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <Badge tone={cred.tone}>{cred.label}</Badge>
                  {n.topics.map((t) => <Badge key={t}>{TOPIC[t] ?? t}</Badge>)}
                  <span>{n.source_name}</span>
                  <span className="tabular">· {kstDateTime(n.published_at)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed">{n.summary_ko}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <a href={n.url} target="_blank" rel="noreferrer" className="font-medium text-red-ink hover:underline">
                    원문: {n.title} ↗
                  </a>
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
