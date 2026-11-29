import Link from "next/link";
import type { Lineup, LineupPlayer } from "@/lib/data";

/** 경기장 위 표시 이름: 한국어 이름 > 기사·TM 표기(보통 성) */
function label(p: LineupPlayer): string {
  return p.name_ko ?? p.name;
}

/**
 * 포메이션 그림. 공격 방향이 위, 골키퍼가 아래.
 * 좌표(x·y %)는 수집 단계에서 정해 둔다 (실제: Transfermarkt 그림, 예상: 포메이션으로 계산).
 */
export function Pitch({ lineup, className = "" }: { lineup: Lineup; className?: string }) {
  const ordered = [...lineup.players].sort((a, b) => b.y - a.y || b.x - a.x);
  return (
    <figure className={`mx-auto w-full max-w-[380px] ${className}`}>
      <div
        role="img"
        aria-label={`${lineup.formation ?? "포메이션 미상"} 선발: ${ordered.map(label).join(", ")}`}
        className="relative aspect-[68/96] w-full overflow-hidden rounded-lg border border-line-2"
        style={{ background: "repeating-linear-gradient(180deg, #16301f 0 8.33%, #1a3a25 8.33% 16.66%)" }}
      >
        {/* 경기장 선 */}
        <div aria-hidden className="absolute inset-[3%] rounded-sm border-2 border-white/35">
          <div className="absolute inset-x-0 top-1/2 border-t-2 border-white/35" />
          <div className="absolute left-1/2 top-1/2 aspect-square w-[28%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/35" />
          <div className="absolute left-1/2 top-0 h-[16%] w-[58%] -translate-x-1/2 border-2 border-t-0 border-white/35" />
          <div className="absolute left-1/2 top-0 h-[6%] w-[26%] -translate-x-1/2 border-2 border-t-0 border-white/35" />
          <div className="absolute bottom-0 left-1/2 h-[16%] w-[58%] -translate-x-1/2 border-2 border-b-0 border-white/35" />
          <div className="absolute bottom-0 left-1/2 h-[6%] w-[26%] -translate-x-1/2 border-2 border-b-0 border-white/35" />
        </div>

        {lineup.players.map((p, i) => {
          const body = (
            <>
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-red font-display text-[15px] leading-none text-white shadow-md sm:h-9 sm:w-9 sm:text-base">
                {p.shirt ?? ""}
                {p.captain && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-paper font-label text-[10px] font-bold text-paper-ink">C</span>
                )}
              </span>
              <span className="mt-0.5 max-w-[76px] truncate rounded bg-black/75 px-1.5 py-px text-[11px] font-bold leading-tight text-white sm:max-w-[90px] sm:text-xs">
                {label(p)}
              </span>
            </>
          );
          const pos = { left: `${p.x}%`, top: `${p.y}%` };
          const cls = "absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center";
          return p.player_id ? (
            <Link key={i} href={`/players/${p.player_id}`} className={`${cls} hover:[&>span:first-child]:bg-red-ink`} style={pos}>{body}</Link>
          ) : (
            <div key={i} className={cls} style={pos}>{body}</div>
          );
        })}
      </div>
    </figure>
  );
}

/** 라인업 출처 한 줄 */
export function LineupSource({ lineup }: { lineup: Lineup }) {
  return (
    <p className="text-xs leading-relaxed text-muted">
      {lineup.kind === "predicted" ? "예상 라인업 출처: " : "출처: "}
      {lineup.source_url
        ? <a href={lineup.source_url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:underline">{lineup.source_name}</a>
        : lineup.source_name}
      {lineup.kind === "predicted" && " · 기사 내용을 자동으로 정리한 것이라 실제 선발과 다를 수 있어요"}
    </p>
  );
}
