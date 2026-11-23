"use client";

import { useEffect, useRef, useState } from "react";
import { euro, plainDate } from "@/lib/format";

type Point = { valued_on: string; value_eur: number; club_name: string | null };

const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 52 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

/** 시장가치 추이 (단일 계열 → 범례 없음, 제목이 계열 이름). 가로선 위 툴팁, 표로 보기 제공. */
export function MarketValueChart({ points }: { points: Point[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0); // 잰 뒤에 그림 (서버 렌더에서 고정 폭으로 넘치지 않게)
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (points.length === 0) return null;

  const t = points.map((p) => new Date(`${p.valued_on}T00:00:00Z`).getTime());
  const t0 = t[0], t1 = t[t.length - 1] === t0 ? t0 + 86_400_000 : t[t.length - 1];
  const yMax = niceMax(Math.max(...points.map((p) => p.value_eur)));
  const iw = width - PAD.left - PAD.right, ih = H - PAD.top - PAD.bottom;
  const x = (ms: number) => PAD.left + ((ms - t0) / (t1 - t0)) * iw;
  const y = (v: number) => PAD.top + ih - (v / yMax) * ih;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(t[i]).toFixed(1)},${y(p.value_eur).toFixed(1)}`).join("");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);

  // 가로축: 연도 눈금 (너무 많으면 건너뜀)
  const y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear();
  const step = Math.max(1, Math.ceil((y1 - y0 + 1) / Math.max(2, Math.floor(iw / 70))));
  const years: number[] = [];
  for (let yr = y0 + 1; yr <= y1; yr += step) years.push(yr);

  const peak = points.reduce((b, p, i) => (p.value_eur > points[b].value_eur ? i : b), 0);
  const last = points.length - 1;
  const labelIdx = peak === last ? [last] : [peak, last];

  function nearest(clientX: number) {
    const rect = wrap.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < t.length; i++) if (Math.abs(x(t[i]) - px) < Math.abs(x(t[best]) - px)) best = i;
    return best;
  }

  const h = hover != null ? points[hover] : null;

  return (
    <div>
      <div
        ref={wrap}
        className="relative outline-none"
        tabIndex={0}
        role="img"
        aria-label={`시장가치 추이: ${plainDate(points[0].valued_on)} ${euro(points[0].value_eur)}부터 ${plainDate(points[last].valued_on)} ${euro(points[last].value_eur)}까지, 최고 ${euro(points[peak].value_eur)}`}
        onPointerMove={(e) => setHover(nearest(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(last)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? last) - 1));
          if (e.key === "ArrowRight") setHover((v) => Math.min(last, (v ?? last) + 1));
        }}
      >
        {width === 0 ? <div style={{ height: H }} /> : <svg width={width} height={H} className="block">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="tabular fill-[var(--muted)] text-[11px]">{euro(v)}</text>
            </g>
          ))}
          {years.map((yr) => {
            const xx = x(Date.UTC(yr, 0, 1));
            return <text key={yr} x={xx} y={H - 8} textAnchor="middle" className="tabular fill-[var(--muted)] text-[11px]">{yr}</text>;
          })}
          <path d={path} fill="none" stroke="var(--red)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {labelIdx.map((i) => (
            <g key={i}>
              <circle cx={x(t[i])} cy={y(points[i].value_eur)} r={4} fill="var(--red)" stroke="var(--surface)" strokeWidth={2} />
              <text x={x(t[i])} y={y(points[i].value_eur) - 10} textAnchor={i === last ? "end" : "middle"}
                paintOrder="stroke" stroke="var(--surface)" strokeWidth={4} strokeLinejoin="round"
                className="tabular fill-[var(--ink)] text-[11px] font-medium">
                {i === last ? `현재 ${euro(points[i].value_eur)}` : `최고 ${euro(points[i].value_eur)}`}
              </text>
            </g>
          ))}
          {h && hover != null && (
            <g pointerEvents="none">
              <line x1={x(t[hover])} x2={x(t[hover])} y1={PAD.top} y2={PAD.top + ih} stroke="var(--muted)" strokeWidth={1} />
              <circle cx={x(t[hover])} cy={y(h.value_eur)} r={5} fill="var(--red)" stroke="var(--surface)" strokeWidth={2} />
            </g>
          )}
        </svg>}
        {h && hover != null && (
          <div
            className="pointer-events-none absolute top-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
            style={x(t[hover]) > width / 2 ? { right: width - x(t[hover]) + 10 } : { left: x(t[hover]) + 10 }}
          >
            <p className="tabular text-sm font-bold text-ink">{euro(h.value_eur)}</p>
            <p className="tabular text-muted">{plainDate(h.valued_on)}{h.club_name ? ` · ${h.club_name}` : ""}</p>
          </div>
        )}
      </div>

      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted hover:text-ink">표로 보기 ({points.length}개 시점)</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <thead><tr className="text-muted"><th className="py-1 font-medium">평가일</th><th className="py-1 font-medium">소속</th><th className="py-1 text-right font-medium">시장가치</th></tr></thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.valued_on} className="border-t border-line">
                <td className="tabular py-1">{plainDate(p.valued_on)}</td>
                <td className="py-1">{p.club_name ?? "—"}</td>
                <td className="tabular py-1 text-right">{euro(p.value_eur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
