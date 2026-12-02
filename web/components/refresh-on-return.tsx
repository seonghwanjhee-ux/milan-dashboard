"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const STALE_MS = 3 * 60_000;

/**
 * 다시 돌아오면 최신 데이터로: 탭·앱을 다시 열었을 때(숨겨진 지 3분 이상, 또는 뒤로가기 캐시에서 복원)
 * 서버에서 화면을 다시 받아 온다. 새로고침을 누르지 않아도 된다.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > STALE_MS) router.refresh();
      hiddenAt = 0;
    };
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) router.refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
  return null;
}
