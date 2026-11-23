import { initials } from "@/lib/format";

/**
 * 로고 자리. 구단 엠블럼은 상표권 때문에 1단계에서 쓰지 않는다.
 * 나중에 자체 로고가 생기면 이 컴포넌트만 바꾸면 된다.
 */
export function SiteLogo({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-md"
      style={{
        width: size, height: size,
        background: "repeating-linear-gradient(90deg, var(--red) 0 25%, var(--black) 25% 50%)",
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,.25)",
      }}
    />
  );
}

/** 선수 사진 대신 이니셜. 초상권 때문에 사진은 직접 호스팅하지 않는다. */
export function PlayerAvatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-black font-bold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {initials(name)}
    </span>
  );
}
