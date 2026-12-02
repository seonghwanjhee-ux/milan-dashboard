import Link from "next/link";
import { MilanCrest } from "./milan-crest";
import { NavLinks } from "./nav-links";
import { AuthButton } from "./auth/auth-button";
import { getLastUpdated } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { SOURCE } from "@/lib/labels";
import { NAV, SITE } from "@/lib/site";

export async function Header() {
  const updated = await getLastUpdated();
  const latest = updated[0];
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-[1240px] items-center gap-x-5 px-4 py-2.5 sm:flex-wrap sm:gap-y-3 sm:px-6 sm:py-3.5">
        <Link href="/" className="flex items-center gap-3.5">
          <MilanCrest size={44} />
          <span>
            <span className="block font-display text-[26px] leading-none tracking-[0.5px]">{SITE.name}</span>
            <span className="mt-0.5 block font-label text-[13px] text-muted">{SITE.tagline}</span>
          </span>
        </Link>
        <NavLinks items={NAV} />
        <p className="hidden text-xs text-muted sm:block" title={updated.map((u) => `${SOURCE[u.source] ?? u.source}: ${kstDateTime(u.finishedAt)}`).join("\n")}>
          {latest ? <>갱신 <span className="tabular">{kstDateTime(latest.finishedAt)}</span> KST</> : "수집 전"}
        </p>
        <div className="ml-auto"><AuthButton /></div>
      </div>
    </header>
  );
}

export function Footer() {
  const hasForm = !SITE.feedbackFormUrl.startsWith("[");
  return (
    <footer className="mt-16 border-t border-line">
      <div aria-hidden className="stripe-band" />
      <div className="mx-auto max-w-[1240px] px-4 py-6 text-center text-[13px] leading-relaxed text-faint sm:px-6">
        <p>비영리 팬 프로젝트 · AC Milan과 무관한 비공식 사이트</p>
        <p className="mt-1">
          데이터 출처: football-data.org (경기·순위·득점 순위), 위키백과 (밀란 시즌 기록·경기별 득점·카드 시간·유로파리그 순위), 각 뉴스 매체 (부상·라인업, 원문 링크),
          Transfermarkt (시장가치·계약·출전시간·경기별 기록 — 자동 수집이 막혀 마지막 수집분),
          Understat (xG, 복구 대기 중), Wikimedia Commons (선수 사진). 연봉은 공개 보도 기반 추정치 · 모든 시각은 KST
        </p>
        <p className="mt-1 flex flex-wrap justify-center gap-x-3">
          <Link href="/credits" className="underline-offset-2 hover:text-ink hover:underline">사진 출처·라이선스</Link>
          <Link href="/privacy" className="font-semibold underline-offset-2 hover:text-ink hover:underline">개인정보처리방침</Link>
          <Link href="/terms" className="underline-offset-2 hover:text-ink hover:underline">이용약관</Link>
        </p>
        {/* 피드백 폼 주소를 lib/site.ts에 넣으면 나타난다 */}
        {hasForm && (
          <p className="mt-2">
            <a href={SITE.feedbackFormUrl} target="_blank" rel="noreferrer" className="font-medium text-red-ink hover:underline">의견 보내기</a>
          </p>
        )}
      </div>
    </footer>
  );
}
