import type { ReactNode } from "react";

/** 기록 범위 칩 이름. 토글로 바뀌는 범위는 SA·ALL, 고정 범위는 대회 코드 그대로 */
const LABEL: Record<string, string> = { SA: "세리에A", ALL: "전 대회", EL: "유로파리그", CI: "코파 이탈리아" };

/**
 * 표·카드 제목 옆(늘 같은 자리)에 붙는 기록 범위 표시.
 * fixed: 그 표가 늘 한 범위만 다룰 때 (예: 세리에A 순위). 없으면 토글을 따라 바뀐다.
 */
export function ScopeChip({ fixed }: { fixed?: string }) {
  const cls = "inline-flex shrink-0 items-center rounded-full border border-line-2 px-2 py-px align-middle text-[11px] font-semibold leading-4 text-muted";
  if (fixed) return <span className={cls} title="기록 범위">{LABEL[fixed] ?? fixed}</span>;
  return (
    <span className={cls} title="기록 범위 (위 토글로 바꿀 수 있어요)">
      <span className="scope-sa">세리에A</span><span className="scope-all">전 대회</span>
    </span>
  );
}

/** 토글에 따라 둘 중 하나만 보이는 값 */
export function Scoped({ sa, all }: { sa: ReactNode; all: ReactNode }) {
  return <><span className="scope-sa">{sa}</span><span className="scope-all">{all}</span></>;
}
