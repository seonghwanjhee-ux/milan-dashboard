import type { ReactNode } from "react";

/** 페이지 공통 폭 (목업: 최대 1240px, 좌우 24px) */
export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1240px] px-4 sm:px-6 ${className}`}>{children}</div>;
}

/** 기울인 응원 걸개 모양의 섹션 제목. 흰 바탕·빨간 바탕을 번갈아 쓴다 */
export function SectionLabel({ title, ko, sub, tone = "white", action, scope }: {
  title: string; ko?: string; sub?: string; tone?: "white" | "red"; action?: ReactNode; scope?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
      <span className={`inline-block -skew-x-12 px-[18px] py-1.5 font-display text-2xl leading-none ${tone === "red" ? "bg-red text-white" : "bg-paper text-paper-ink"}`}>
        {title}
      </span>{" "}
      {ko && <span className="font-label text-[17px] font-semibold text-ink-2">{ko}</span>}{" "}
      {scope}
      {sub && <span className="basis-full text-[15px] text-muted sm:basis-auto">{sub}</span>}
      {action && <span className="ml-auto">{action}</span>}
    </div>
  );
}

/** 전광판 패널 (Panchina) */
export function Card({ title, action, children, className = "", scope }: {
  title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; scope?: ReactNode;
}) {
  return (
    // min-w-0: 그리드 안에서 넓은 표 때문에 카드가 화면 밖으로 늘어나지 않게 (표는 안에서 가로 스크롤)
    <section className={`min-w-0 rounded-lg border border-line bg-surface ${className}`}>
      {title && (
        <header className="flex items-center justify-between gap-3 px-5 pt-[18px]">
          <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-bold">{title}{scope}</h2>
          {action}
        </header>
      )}
      <div className="px-5 pb-5 pt-4">{children}</div>
    </section>
  );
}

const TONES = {
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-red-soft text-red-ink",
  info: "bg-info-soft text-info",
  neutral: "border border-line-2 text-muted",
  dark: "bg-paper text-paper-ink",
  red: "bg-red text-white",
} as const;

export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

/** 도장 라벨 (흰 종이 위). 살짝 기울인 테두리 글자 */
export function Stamp({ children, color = "red", tilt = -3, className = "", small = false }: {
  children: ReactNode; color?: "green" | "red" | "ink" | "amber"; tilt?: number; className?: string; small?: boolean;
}) {
  const c = { green: "border-stamp-green text-stamp-green", red: "border-stamp-red text-stamp-red",
    ink: "border-paper-ink text-paper-ink", amber: "border-stamp-amber text-stamp-amber" }[color];
  return (
    <span className={`inline-block flex-none whitespace-nowrap font-label font-bold leading-none ${small ? "border-[1.5px] px-1.5 py-[3px] text-xs" : "border-2 px-2.5 py-1 text-[15px]"} ${c} ${className}`}
      style={{ transform: `rotate(${tilt}deg)` }}>
      {children}
    </span>
  );
}

/** 데이터가 아직 없거나 소스가 멈췄을 때 */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mt-1 text-xs leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

/** 최근 경기 결과 타일 (목업: 승 빨강, 무 회색, 패 흰색) */
export function ResultBadge({ result, size = "sm" }: { result: "W" | "D" | "L" | null; size?: "sm" | "lg" }) {
  if (!result) return null;
  const map = { W: ["승", "bg-red text-white"], D: ["무", "bg-[#5a5a5a] text-white"], L: ["패", "bg-paper text-paper-ink"] } as const;
  const [label, cls] = map[result];
  const dim = size === "lg" ? "h-11 w-10 text-[22px]" : "h-6 w-6 text-sm";
  return (
    <span className={`inline-flex items-center justify-center rounded font-display leading-none ${dim} ${cls}`} title={label}>
      {label}
    </span>
  );
}
