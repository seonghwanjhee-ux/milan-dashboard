import Image from "next/image";
import type { Photo, Team } from "@/lib/data";
import { initials } from "@/lib/format";

/**
 * 엠블럼 자리 (점선 방패). 구단 엠블럼은 상표권 때문에 1단계에서 쓰지 않는다.
 * 나중에 자체 로고가 생기면 이 컴포넌트만 바꾸면 된다.
 */
export function CrestSlot({ w = 46, h = 56, label = "공식\n엠블럼", tone = "dark", className = "" }: {
  w?: number; h?: number; label?: string; tone?: "dark" | "paper" | "onRed"; className?: string;
}) {
  const color = tone === "paper" ? "border-[#9a9a9a] text-paper-muted" : tone === "onRed" ? "border-white text-white" : "border-[#6b6b6b] text-muted";
  return (
    <span aria-hidden
      className={`inline-flex shrink-0 items-center justify-center whitespace-pre-line border-[1.5px] border-dashed text-center leading-tight ${color} ${className}`}
      style={{ width: w, height: h, borderRadius: `6px 6px ${w / 2}px ${w / 2}px`, fontSize: Math.max(9, Math.round(w / 4.6)) }}>
      {label}
    </span>
  );
}

/** @deprecated 헤더 로고 자리 → CrestSlot */
export function SiteLogo({ size = 32 }: { size?: number }) {
  return <CrestSlot w={size} h={Math.round(size * 1.2)} label="" />;
}

/** 선수 얼굴: 사진이 있으면 사진, 없으면 등번호(없으면 이니셜) */
export function PlayerAvatar({ name, size = 36, photo, shirt }: { name: string; size?: number; photo?: Photo | null; shirt?: number | null }) {
  if (photo) {
    return (
      <span className="relative inline-block shrink-0 overflow-hidden rounded-full bg-red" style={{ width: size, height: size }}>
        <Image src={photo.url} alt="" fill sizes={`${size}px`} className="object-cover object-top" />
      </span>
    );
  }
  return (
    <span aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-red font-display text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * (shirt != null ? 0.48 : 0.4)) }}>
      {shirt ?? initials(name)}
    </span>
  );
}

/** 사진 출처 표기 (CC BY·BY-SA는 작가·라이선스 표기가 조건) */
export function PhotoCredit({ photo, className = "" }: { photo: Photo; className?: string }) {
  // 직접 올린 사진: 원본 주소·라이선스가 없다. 출처를 적어 둔 경우만 표기
  if (!photo.original_url) return photo.author ? <p className={`truncate leading-snug ${className}`}>사진: {photo.author}</p> : null;
  return (
    <p className={`truncate leading-snug ${className}`} title={`사진: ${photo.author ?? "작가 미상"} / ${photo.license}`}>
      사진: <a href={photo.original_url} target="_blank" rel="noreferrer" className="hover:underline">{photo.author ?? "작가 미상"}</a>
      {" / "}
      {photo.license_url
        ? <a href={photo.license_url} target="_blank" rel="noreferrer" className="hover:underline">{photo.license}</a>
        : photo.license}
    </p>
  );
}

/**
 * 구단 엠블럼 아이콘 (64px 이하로만). 받아 둔 엠블럼이 없으면 점선 방패 자리.
 * PNG는 Vercel 이미지 최적화(캐시)를 거친다 — 방문이 늘어도 Supabase에서 매번 받지 않게.
 */
/** 엠블럼이 없는 팀(유로파리그 상대 등) 약자: 'Sunderland' → 'SUN', 'Red Bull Salzburg' → 'RBS' */
export function teamAbbr(name: string): string {
  const words = name.replace(/\b(A\.?F\.?C|F\.?C|S\.?C|A\.?C|S\.?S\.?C|Calcio|CF|SK|FK)\b\.?/gi, "")
    .replace(/[^\p{L}\s-]/gu, "").split(/[\s-]+/).filter(Boolean);
  if (!words.length) return "?";
  return (words.length === 1 ? words[0].slice(0, 3) : words.slice(0, 3).map((w) => w[0]).join("")).toUpperCase();
}

export function TeamCrest({ team, name, size = 20, slot }: {
  team?: Team | null; name?: string | null; size?: number; slot?: { w: number; h: number; tone?: "dark" | "paper" };
}) {
  const px = Math.min(64, size);
  if (team?.crest) {
    // PNG는 Vercel 이미지 캐시를 거쳐서 Supabase 전송량을 아낀다. SVG는 최적화 대상이 아니라 그대로
    return <Image src={team.crest} alt={`${team.name} 엠블럼`} width={px} height={px} unoptimized={team.crest.endsWith(".svg")}
      className="inline-block shrink-0 object-contain" style={{ width: px, height: px }} />;
  }
  // 엠블럼이 없으면 팀 약자 배지 (팀 이름을 알 때). 이름도 모르면 자리만 비워 둔다
  const label = team?.short_name ? teamAbbr(team.short_name) : team?.name ? teamAbbr(team.name) : name ? teamAbbr(name) : null;
  if (label) {
    const w = slot ? Math.min(slot.w, px) : px;
    return (
      <span aria-hidden title={team?.name ?? name ?? undefined}
        className={`inline-flex shrink-0 items-center justify-center rounded-md border font-label font-bold leading-none ${slot?.tone === "paper" ? "border-paper-line bg-[#ececec] text-paper-ink" : "border-line-2 bg-surface-2 text-ink-2"}`}
        style={{ width: w, height: w, fontSize: Math.max(8, Math.round(w * 0.3)) }}>
        {label}
      </span>
    );
  }
  if (slot) return <CrestSlot w={slot.w} h={slot.h} label="엠블럼" tone={slot.tone ?? "dark"} />;
  return <span aria-hidden className="inline-block shrink-0" style={{ width: px, height: px }} />;
}
