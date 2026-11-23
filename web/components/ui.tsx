import type { ReactNode } from "react";

export function Card({ title, action, children, className = "" }: {
  title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    // min-w-0: 그리드 안에서 넓은 표 때문에 카드가 화면 밖으로 늘어나지 않게 (표는 안에서 가로 스크롤)
    <section className={`min-w-0 rounded-xl border border-line bg-surface ${className}`}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="text-[15px] font-bold tracking-tight">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

const TONES = {
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-red-soft text-red-ink",
  info: "bg-info-soft text-info",
  neutral: "bg-surface-2 text-muted border border-line",
  dark: "bg-black text-white",
} as const;

export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

/** 데이터가 아직 없거나 소스가 멈췄을 때 */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line bg-surface-2 px-4 py-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mt-1 text-xs leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

export function ResultBadge({ result }: { result: "W" | "D" | "L" | null }) {
  if (!result) return null;
  const map = { W: ["승", "bg-good text-white"], D: ["무", "bg-muted text-white"], L: ["패", "bg-red text-white"] } as const;
  const [label, cls] = map[result];
  return (
    <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${cls}`} title={label}>
      {label}
    </span>
  );
}
