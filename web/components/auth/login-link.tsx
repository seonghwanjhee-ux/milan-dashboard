"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * 로그인 링크: 누를 때 지금 주소를 읽어 /login?next=… 으로 보낸다.
 * (렌더 중에 주소를 읽으면 동적 경로가 정적으로 미리 그려지지 못해서)
 */
export function LoginLink({ children, className = "" }: { children: ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <a href="/login" className={className} onClick={(e) => {
      e.preventDefault();
      router.push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }}>{children}</a>
  );
}
