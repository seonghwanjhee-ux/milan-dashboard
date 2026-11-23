import { COMP_COLOR, COMP_SHORT, sortComps } from "@/lib/competitions";
import { COMPETITION } from "@/lib/labels";

type Part = { code: string; value: number };

/**
 * 하나의 전체(출전시간)를 대회별로 나눈 막대.
 * thin: 8px, 둥근 끝, 글자 없음 (표 안). tall: 28px, 블록마다 비율 표시 + 범례.
 * 0인 대회는 그리지 않는다. 블록 사이 2px 흰 간격.
 */
export function CompSplitBar({ parts, unit = "분", variant = "thin" }: {
  parts: Part[]; unit?: string; variant?: "thin" | "tall";
}) {
  const shown = sortComps(parts.filter((p) => p.value > 0).map((p) => p.code))
    .map((code) => parts.find((p) => p.code === code)!);
  const total = shown.reduce((s, p) => s + p.value, 0);
  const label = (p: Part) => `${COMPETITION[p.code] ?? p.code} ${p.value.toLocaleString("ko-KR")}${unit} (${Math.round((p.value / total) * 100)}%)`;
  const aria = total ? shown.map(label).join(", ") : "기록 없음";

  if (variant === "thin") {
    if (!total) return <div className="h-2 rounded-full bg-surface-2" aria-label={aria} role="img" />;
    return (
      <div className="flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={aria} title={aria}>
        {shown.map((p) => (
          <span key={p.code} style={{ width: `${(p.value / total) * 100}%`, background: COMP_COLOR[p.code] ?? "var(--muted)" }} />
        ))}
      </div>
    );
  }

  return (
    <div>
      {total ? (
        <div className="flex h-7 gap-[2px]" role="img" aria-label={aria}>
          {shown.map((p) => {
            const share = p.value / total;
            return (
              <span key={p.code} title={label(p)}
                className="flex items-center rounded-[4px] px-2 text-xs font-medium text-white"
                style={{ width: `${share * 100}%`, background: COMP_COLOR[p.code] ?? "var(--muted)" }}>
                {share >= 0.12 ? `${Math.round(share * 100)}%` : ""}
              </span>
            );
          })}
        </div>
      ) : <div className="h-7 rounded-[4px] bg-surface-2" role="img" aria-label={aria} />}
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {sortComps(parts.map((p) => p.code)).map((code) => {
          const p = parts.find((x) => x.code === code)!;
          return (
            <li key={code} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COMP_COLOR[code] ?? "var(--muted)" }} />
              {COMP_SHORT[code] ?? code} <span className="tabular text-ink">{p.value.toLocaleString("ko-KR")}{unit}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
