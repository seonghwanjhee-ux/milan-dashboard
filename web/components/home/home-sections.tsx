"use client";

import { useState, type ReactNode } from "react";
import { usePref } from "@/lib/prefs";

export type HomeSection = { id: string; label: string; node: ReactNode; pinned?: boolean };
type Layout = { order: string[]; hidden: string[] };
const DEFAULT: Layout = { order: [], hidden: [] };

/**
 * 홈 섹션 순서 바꾸기·숨기기. 설정은 이 브라우저에만 저장한다.
 * 처음 화면(서버)은 기본 순서로 그리고, 브라우저에서 저장된 설정을 적용한다.
 */
export function HomeSections({ sections }: { sections: HomeSection[] }) {
  const [layout, setLayout] = usePref<Layout>("home-layout", DEFAULT);
  const [open, setOpen] = useState(false);
  const ids = sections.map((s) => s.id);
  // 저장된 순서에 없는 새 섹션은 원래 자리 순서대로 뒤에 붙인다
  // 경기 주기로 맨 위에 올리는 섹션(pinned, 예: 경기 끝나고 24시간 동안 '경기 결과')은 저장된 순서보다 앞
  const pinned = sections.filter((s) => s.pinned).map((s) => s.id);
  const saved = [...layout.order.filter((id) => ids.includes(id)), ...ids.filter((id) => !layout.order.includes(id))];
  const order = [...pinned, ...saved.filter((id) => !pinned.includes(id))];
  const byId = Object.fromEntries(sections.map((s) => [s.id, s]));

  function move(id: string, dir: -1 | 1) {
    const i = order.indexOf(id), j = i + dir;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setLayout({ ...layout, order: next });
  }
  function toggle(id: string) {
    setLayout({ ...layout, order, hidden: layout.hidden.includes(id) ? layout.hidden.filter((x) => x !== id) : [...layout.hidden, id] });
  }

  return (
    <>
      <div className="-mb-8 flex items-center justify-end gap-2.5">
        <span id="layout-hint" className="text-xs text-faint">홈 섹션 순서·표시를 바꿔요 (이 브라우저에만 저장)</span>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-describedby="layout-hint"
          className="min-h-9 shrink-0 rounded border border-line-2 px-3 py-1.5 font-label text-[15px] font-semibold text-muted hover:text-ink">
          ⚙ 화면 구성
        </button>
      </div>
      {open && (
        <div className="rounded-lg border border-line bg-surface p-4">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="font-bold">홈 화면 구성 <span className="text-xs font-normal text-muted">이 브라우저에만 저장돼요</span></p>
            <button type="button" onClick={() => setLayout(DEFAULT)} className="text-xs text-muted hover:text-ink">기본값으로</button>
          </div>
          <ol className="flex flex-col gap-1">
            {order.map((id, i) => (
              <li key={id} className="flex items-center gap-2 rounded border border-line px-2 py-1.5 text-sm">
                <input id={`show-${id}`} type="checkbox" checked={!layout.hidden.includes(id)} onChange={() => toggle(id)} className="accent-red" />
                <label htmlFor={`show-${id}`} className="flex-1">{byId[id].label}</label>
                <button type="button" onClick={() => move(id, -1)} disabled={i === 0} aria-label={`${byId[id].label} 위로`}
                  className="rounded px-2 text-muted hover:text-ink disabled:opacity-30">↑</button>
                <button type="button" onClick={() => move(id, 1)} disabled={i === order.length - 1} aria-label={`${byId[id].label} 아래로`}
                  className="rounded px-2 text-muted hover:text-ink disabled:opacity-30">↓</button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {order.filter((id) => !layout.hidden.includes(id)).map((id) => <div key={id} className="contents">{byId[id].node}</div>)}
    </>
  );
}
