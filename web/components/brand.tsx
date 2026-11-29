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

/** 선수 사진 대신 이니셜. 초상권 때문에 사진은 직접 호스팅하지 않는다. */
export function PlayerAvatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-red font-display text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
      {initials(name)}
    </span>
  );
}
