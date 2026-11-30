"use client";

import { useEffect, useRef, useState } from "react";

export type PaceSeries = { name: string; color: string; dashed?: boolean; points: { x: number; y: number }[] };

const H = 240;
const PAD = { top: 14, right: 64, bottom: 28, left: 36 };

/** 눈금 간격: 1·2·5·10… 중 눈금이 4~6개가 되는 값 */
function niceStep(max: number): number {
  const raw = Math.max(1, max) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((m) => m >= raw)!;
}

/**
 * 라운드별 누적 값 꺾은선 (계열 여러 개). 범례 + 오른쪽 끝 직접 라벨, 마우스를 올리면 그 라운드 값.
 * 축은 하나(누적 값). 계열 색은 텍스트에 쓰지 않고 표식에만 쓴다.
 */
export function PaceChart({ series, unit, xLabel = "라운드" }: { series: PaceSeries[]; unit: string; xLabel?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return null;
  const xMax = Math.max(...all.map((p) => p.x));
  const step = niceStep(Math.max(...all.map((p) => p.y)));
  const yMax = Math.max(step, Math.ceil(Math.max(...all.map((p) => p.y)) / step) * step);
  const iw = width - PAD.left - PAD.right, ih = H - PAD.top - PAD.bottom;
  const x = (v: number) => PAD.left + ((v - 0) / Math.max(1, xMax)) * iw;
  const y = (v: number) => PAD.top + ih - (v / yMax) * ih;
  const yTicks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const xStep = Math.max(1, Math.ceil(xMax / Math.max(2, Math.floor(iw / 40))));
  const xTicks = Array.from({ length: Math.floor(xMax / xStep) }, (_, i) => (i + 1) * xStep);

  function onMove(clientX: number) {
    const rect = wrap.current!.getBoundingClientRect();
    const v = Math.round(((clientX - rect.left - PAD.left) / iw) * xMax);
    setHover(Math.min(xMax, Math.max(1, v)));
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        {series.map((s) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <svg width="18" height="8" aria-hidden><line x1="0" y1="4" x2="18" y2="4" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? "4 3" : undefined} /></svg>
            {s.name}
          </li>
        ))}
      </ul>
      <div ref={wrap} className="relative w-full" style={{ height: H }}
        onMouseMove={(e) => onMove(e.clientX)} onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => onMove(e.touches[0].clientX)} onTouchMove={(e) => onMove(e.touches[0].clientX)}>
        {width > 0 && (
          <svg width={width} height={H} role="img"
            aria-label={series.map((s) => `${s.name} ${s.points.at(-1)?.y ?? 0}${unit}`).join(", ")}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={PAD.left + iw} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{t}</text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={x(t)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--muted)">{t}</text>
            ))}
            <text x={PAD.left + iw} y={H - 8} textAnchor="end" fontSize="11" fill="var(--faint)" dx={PAD.right - 4}>{xLabel}</text>
            {series.map((s) => {
              const pts = [{ x: 0, y: 0 }, ...s.points];
              const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join("");
              const end = s.points.at(-1);
              return (
                <g key={s.name}>
                  <path d={d} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? "5 4" : undefined} strokeLinejoin="round" />
                  {end && (
                    <text x={x(end.x) + 6} y={y(end.y) + 4} fontSize="11" fill="var(--ink-2)">{end.y}</text>
                  )}
                </g>
              );
            })}
            {hover != null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--line-2)" />
                {series.map((s) => {
                  const p = s.points.find((q) => q.x === hover);
                  return p ? <circle key={s.name} cx={x(p.x)} cy={y(p.y)} r="4.5" fill={s.color} stroke="var(--surface)" strokeWidth="2" /> : null;
                })}
              </g>
            )}
          </svg>
        )}
        {hover != null && width > 0 && (
          <div className="pointer-events-none absolute top-1 z-10 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow"
            style={{ left: Math.min(width - 150, Math.max(0, x(hover) + 10)) }}>
            <p className="mb-0.5 font-bold">{hover}{xLabel}</p>
            {series.map((s) => {
              const p = s.points.find((q) => q.x === hover);
              return (
                <p key={s.name} className="flex items-center gap-1.5 text-ink-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name} <b className="tabular ml-auto pl-2">{p ? `${p.y}${unit}` : "—"}</b>
                </p>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
