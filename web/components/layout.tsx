import Link from "next/link";
import { SiteLogo } from "./brand";
import { NavLinks } from "./nav-links";
import { getLastUpdated } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { SOURCE } from "@/lib/labels";
import { NAV, SITE } from "@/lib/site";

export async function Header() {
  const updated = await getLastUpdated();
  const latest = updated[0];
  return (
    <header className="bg-black text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5">
          <SiteLogo size={28} />
          <span className="font-bold tracking-tight">{SITE.name}</span>
        </Link>
        <NavLinks items={NAV} />
        <p className="ml-auto text-xs text-white/60" title={updated.map((u) => `${SOURCE[u.source] ?? u.source}: ${kstDateTime(u.finishedAt)}`).join("\n")}>
          {latest ? <>마지막 갱신 <span className="tabular text-white/85">{kstDateTime(latest.finishedAt)}</span></> : "수집 전"}
        </p>
      </div>
      <div className="h-1 bg-red" />
    </header>
  );
}

export function Footer() {
  const hasForm = !SITE.feedbackFormUrl.startsWith("[");
  return (
    <footer className="mt-12 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-3 px-4 py-8 text-xs leading-relaxed text-muted sm:grid-cols-[1fr_auto]">
        <div>
          <p className="font-medium text-ink">비영리 팬 프로젝트이며 AC밀란 구단과 무관합니다.</p>
          <p className="mt-1">
            데이터 출처: football-data.org (경기·순위), Transfermarkt (선수·시장가치·계약·부상·유로파리그 일정),
            Understat (xG, 복구 대기 중), 각 뉴스 매체 (원문 링크). 연봉은 공개 보도 기반 추정치입니다.
          </p>
          <p className="mt-1">모든 시각은 한국 시간(KST)입니다.</p>
        </div>
        <div className="sm:text-right">
          {hasForm ? (
            <a href={SITE.feedbackFormUrl} target="_blank" rel="noreferrer" className="font-medium text-red underline-offset-2 hover:underline">
              의견 보내기
            </a>
          ) : (
            <span title="피드백 폼 주소를 lib/site.ts에 넣으면 링크가 생깁니다">의견 보내기 (준비 중)</span>
          )}
        </div>
      </div>
    </footer>
  );
}
