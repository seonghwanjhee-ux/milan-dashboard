"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 화면을 보고 있는 동안 최신 데이터를 받아 오는 간격 (뉴스 12분·경기 데이터 1시간 주기라 5분이면 충분) */
const LIVE_MS = 5 * 60_000;
/** 다른 앱·탭에 이만큼 있다가 돌아오면 바로 새로 받는다 */
const STALE_MS = 3 * 60_000;

/**
 * 새로고침을 누르지 않아도 최신 데이터로:
 * - 화면이 보이는 동안 5분마다
 * - 3분 넘게 떠나 있다가 돌아왔을 때, 뒤로가기 캐시에서 복원됐을 때
 * router.refresh()는 서버 화면만 갈아 끼워서 스크롤 위치·입력 중인 댓글·토글 상태는 그대로 남는다.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    let hiddenAt = 0;
    const refresh = () => { last = Date.now(); router.refresh(); };

    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - last >= LIVE_MS) refresh();
    }, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > STALE_MS) refresh();
      hiddenAt = 0;
    };
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
  return null;
}
