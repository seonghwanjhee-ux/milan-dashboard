"use client";

import { useState, type ReactNode } from "react";

/**
 * 스티커 앨범 한 포지션의 카드 격자. 휴대폰에서는 처음 4장만 보이고 [N명 더 보기]로 펼친다
 * (28장을 다 펼치면 홈이 6,000px 넘게 길어져서). 데스크톱은 늘 전부.
 */
export function AlbumGrid({ cards, initial = 4 }: { cards: ReactNode[]; initial?: number }) {
  const [open, setOpen] = useState(false);
  const hidden = cards.length - initial;
  return (
    <>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] sm:gap-5">
        {cards.map((c, i) => <div key={i} className={!open && i >= initial ? "max-sm:hidden" : ""}>{c}</div>)}
      </div>
      {hidden > 0 && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          className="min-h-11 rounded-md border border-line-2 text-sm font-semibold text-muted hover:text-ink sm:hidden">
          {open ? "접기" : `${hidden}명 더 보기`}
        </button>
      )}
    </>
  );
}
