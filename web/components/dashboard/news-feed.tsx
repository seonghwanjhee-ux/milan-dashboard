"use client";

import Link from "next/link";
import { useState } from "react";
import type { NewsItem } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { CREDIBILITY, TOPIC } from "@/lib/labels";
import { Empty, Stamp } from "@/components/ui";
import { ReactionBar, useReactions } from "@/components/fan/votes";
import { InlineComments } from "@/components/community/comment-badge";

const TOPICS = ["all", "official", "transfer", "injury", "match", "interview"] as const;
const CREDS = ["all", "official", "reliable", "rumor"] as const;
/** 기본으로 보여줄 최소 중요도 (1 클릭 유도 ~ 5 공식 영입·장기 부상) */
const MIN_IMPORTANCE = 3;

/** 신문 도장: 공식 초록, 유력 검정, 루머 빨강 (이적 루머는 VOCI DI MERCATO) */
function stampOf(n: NewsItem): { text: string; color: "green" | "ink" | "red"; tilt: number } {
  if (n.credibility === "official") return { text: "UFFICIALE · 공식", color: "green", tilt: -3 };
  if (n.credibility === "reliable") return { text: "ATTENDIBILE · 유력", color: "ink", tilt: -1.5 };
  return { text: n.topics.includes("transfer") ? "VOCI DI MERCATO · 이적 루머" : "INDISCREZIONE · 루머", color: "red", tilt: 2 };
}

/** 요약 첫 줄은 제목, 나머지는 본문 */
function split(summary: string | null, fallback: string): { head: string; body: string } {
  let lines = (summary ?? "").split("\n").map((l) => l.replace(/^[-•·\s]+/, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  // 예전 요약 중 줄바꿈 없이 한 줄로 저장된 것은 "~다." 문장 끝에서 나눈다
  if (lines.length === 1) lines = lines[0].split(/(?<=[다요]\.)\s+/);
  if (lines.length === 0) return { head: fallback, body: "" };
  return { head: lines[0], body: lines.slice(1).join(" ") };
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`rounded px-3 py-1.5 font-label text-[15px] font-semibold leading-none max-sm:min-h-11 ${active ? "bg-red text-white" : "border border-line-2 text-muted hover:text-ink"}`}>
      {children}
    </button>
  );
}

export function NewsFeed({ items, limit, compact = false }: { items: NewsItem[]; limit?: number; compact?: boolean }) {
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("all");
  const [cred, setCred] = useState<(typeof CREDS)[number]>("all");
  const [showAll, setShowAll] = useState(false);
  // 뉴스 페이지: 한 번에 10개씩 (길게 스크롤하지 않게)
  const [count, setCount] = useState(10);
  const reactions = useReactions(items.map((n) => n.id));

  if (items.length === 0) {
    return (
      <Empty title="아직 수집된 뉴스가 없어요" />
    );
  }

  const important = items.filter((n) => (n.importance ?? 3) >= MIN_IMPORTANCE);
  const pool = showAll ? items : important;
  const shown = pool
    .filter((n) => topic === "all" || n.topics.includes(topic))
    .filter((n) => cred === "all" || n.credibility === cred)
    .slice(0, limit);
  const visible = limit ? shown : shown.slice(0, count);

  return (
    <div className="flex flex-col gap-3">
      {!compact && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="주제 필터">
            {TOPICS.map((t) => (
              <Pill key={t} active={topic === t} onClick={() => setTopic(t)}>{t === "all" ? "전체 주제" : TOPIC[t]}</Pill>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="신뢰도 필터">
            {CREDS.map((c) => (
              <Pill key={c} active={cred === c} onClick={() => setCred(c)}>{c === "all" ? "모든 신뢰도" : CREDIBILITY[c].label}</Pill>
            ))}
            <label className="ml-auto flex items-center gap-1.5 text-[13px] text-muted">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-red" />
              사소한 소식도 보기 ({items.length - important.length})
            </label>
          </div>
        </div>
      )}
      {shown.length === 0 ? <Empty title="조건에 맞는 기사가 없어요" /> : (
        <ul className="rounded-[10px] bg-paper px-4 py-2 text-paper-ink sm:px-6">
          {visible.map((n) => {
            const st = stampOf(n);
            const { head, body } = split(n.summary_ko, n.title);
            return (
              <li key={n.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-paper-line py-3.5 last:border-0">
                <Stamp small color={st.color} tilt={st.tilt / 2} className="sm:mt-0.5 sm:w-[118px] sm:whitespace-normal sm:text-center sm:leading-tight">{st.text}</Stamp>
                <div className="min-w-0 flex-[1_1_320px]">
                  <h3 className="font-han text-[17px] font-bold leading-snug tracking-[-0.01em]">{head}</h3>
                  {body && <p className={`mt-1 text-sm leading-relaxed text-paper-ink-2 ${compact ? "line-clamp-2" : ""}`}>{body}</p>}
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-paper-muted">
                    {n.cited_reporter && <span className="font-bold text-paper-ink">{n.cited_reporter} ·</span>}
                    <span>{n.source_name}</span>
                    <span className="tabular">· {kstDateTime(n.published_at)}</span>
                    {n.topics.filter((t) => t !== "other" && t !== "official").map((t) => <span key={t}>· {TOPIC[t] ?? t}</span>)}
                    <span>·</span>
                    <a href={n.url} target="_blank" rel="noreferrer" className="font-bold text-stamp-red hover:underline">원문 보기</a>
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <ReactionBar id={n.id} counts={reactions.counts[n.id]} mine={reactions.mine[n.id]} onToggle={reactions.toggle} />
                    <InlineComments kind="news" targetKey={`news:${n.id}`} title={n.title}
                      className="border-paper-line text-paper-muted hover:text-paper-ink" />
                  </div>
                  {(n.related.length > 0 || n.players.length > 0) && (
                    <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-1 text-xs text-paper-muted">
                      {n.related.length > 0 && (
                        <details>
                          <summary className="cursor-pointer hover:text-paper-ink">같은 소식 {n.related.length}곳</summary>
                          <ul className="mt-1 space-y-0.5">
                            {n.related.map((r) => (
                              <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer" className="hover:text-paper-ink hover:underline">{r.source_name} ↗</a></li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {n.players.map((p) => (
                        <Link key={p.id} href={`/players/${p.id}`} className="hover:text-stamp-red">#{p.name_ko ?? p.name}</Link>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {visible.length < shown.length && (
        <button type="button" onClick={() => setCount((c) => c + 10)}
          className="mx-auto min-h-11 rounded-md border border-line-2 px-5 text-sm font-semibold text-muted hover:text-ink">
          더 보기 ({shown.length - visible.length})
        </button>
      )}
    </div>
  );
}
