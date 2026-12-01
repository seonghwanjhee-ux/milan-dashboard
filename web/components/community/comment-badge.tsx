"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { sb } from "@/lib/auth";
import type { ThreadKind } from "./thread";

/**
 * 💬 댓글 수 → 누르면 그 대상의 스레드(/t/종류/대상). 한 화면에 여러 개 있어도 50ms 안의 요청을 한 번에 묶어 부른다.
 */
type Key = `${ThreadKind}|${string}`;
const pending = new Map<Key, ((n: number) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const batch = new Map(pending);
  pending.clear();
  const keys = [...new Set([...batch.keys()].map((k) => k.split("|")[1]))];
  sb().from("threads").select("kind,target_key,comment_count").in("target_key", keys).then(({ data }) => {
    const rows = (data as { kind: string; target_key: string; comment_count: number }[]) ?? [];
    for (const [k, cbs] of batch) {
      const [kind, key] = k.split("|");
      const n = rows.find((r) => r.kind === kind && r.target_key === key)?.comment_count ?? 0;
      cbs.forEach((cb) => cb(n));
    }
  });
}

function count(kind: ThreadKind, key: string, cb: (n: number) => void) {
  const k = `${kind}|${key}` as Key;
  pending.set(k, [...(pending.get(k) ?? []), cb]);
  timer ??= setTimeout(flush, 50);
}

export function CommentBadge({ kind, targetKey, label = "", className = "" }: { kind: ThreadKind; targetKey: string; label?: string; className?: string }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { count(kind, targetKey, setN); }, [kind, targetKey]);
  return (
    <Link href={`/t/${kind}/${encodeURIComponent(targetKey)}`} title="댓글 보기·쓰기"
      className={`inline-flex min-h-8 items-center gap-1 rounded-full border border-line-2 px-2.5 text-xs font-semibold text-muted hover:border-red hover:text-ink ${className}`}>
      <span aria-hidden>💬</span>{n ?? "·"}{label && <span className="font-normal">{label}</span>}
      <span className="sr-only">댓글 {n ?? 0}개</span>
    </Link>
  );
}
