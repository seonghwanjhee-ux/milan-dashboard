"use client";

import { useEffect } from "react";
import { usePref } from "@/lib/prefs";

/**
 * 기록 범위: 세리에A만 / 전 대회. 사이트 전체에 하나의 설정 (이 브라우저에만 저장).
 * 서버는 두 범위 값을 모두 그려 두고, <html data-scope>에 따라 CSS가 하나만 보여준다 (globals.css의 .scope-sa / .scope-all).
 * 그래서 토글을 눌러도 다시 불러오지 않고 바로 바뀐다.
 */
export type Scope = "SA" | "ALL";

export function useScope(): [Scope, (s: Scope) => void] {
  return usePref<Scope>("scope", "ALL");
}

/** 저장된 범위를 <html data-scope>에 반영 (레이아웃에 한 번) */
export function ScopeSync() {
  const [scope] = useScope();
  useEffect(() => {
    document.documentElement.dataset.scope = scope;
  }, [scope]);
  return null;
}

/** 페이지 단위 범위 토글 */
export function ScopeToggle({ className = "" }: { className?: string }) {
  const [scope, setScope] = useScope();
  const opts: [Scope, string][] = [["SA", "세리에A"], ["ALL", "전 대회"]];
  return (
    <div role="group" aria-label="기록 범위" className={`inline-flex rounded-lg border border-line bg-surface-2 p-0.5 ${className}`}>
      {opts.map(([v, label]) => (
        <button key={v} type="button" onClick={() => setScope(v)} aria-pressed={scope === v}
          className={`min-h-9 max-sm:min-h-11 rounded-md px-3 text-sm font-semibold ${scope === v ? "bg-paper text-paper-ink" : "text-muted hover:text-ink"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
