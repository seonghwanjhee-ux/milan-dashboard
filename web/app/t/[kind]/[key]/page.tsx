import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ThreadView, type ThreadKind } from "@/components/community/thread";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "댓글" };

const KINDS: Record<string, string> = {
  player: "선수", match_stats: "경기 기록", chart: "지표", news: "뉴스", lineup: "예상 라인업",
  match_preview: "경기 프리뷰", match_live: "경기 라이브", match_review: "경기 리뷰",
};
/** 차트 스레드 이름 (target_key → 제목) */
const CHARTS: Record<string, string> = {
  "stats:goals_by_15": "시간대별 득실", "stats:first_goal": "선제골·선실점", "stats:formations": "포메이션별 성적",
  "stats:player_impact": "뛴 경기 팀 성적", "stats:salary_value": "연봉 대비 기여", "stats:pace": "승점 페이스",
};

export default function ThreadPage(props: PageProps<"/t/[kind]/[key]">) {
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <Suspense fallback={<p className="py-16 text-center text-muted">불러오는 중…</p>}>
        <ThreadContent params={props.params} />
      </Suspense>
    </Container>
  );
}

async function ThreadContent({ params }: { params: Promise<{ kind: string; key: string }> }) {
  const { kind, key: raw } = await params;
  const key = decodeURIComponent(raw);
  if (!KINDS[kind] || !/^[a-z_]+:[a-z0-9_]+$/.test(key)) notFound();
  const [type, id] = key.split(":");
  // 대상으로 돌아가는 링크와 제목
  const back = type === "player" ? { href: `/players/${id}`, text: "선수 페이지" }
    : type === "match" || type === "lineup" ? { href: `/matches/${id}`, text: "경기 상세" }
    : type === "news" ? { href: "/news", text: "뉴스" }
    : { href: "/stats", text: "통계" };
  const title = kind === "chart" ? `${CHARTS[key] ?? "지표"} 이야기` : kind === "news" ? `뉴스 #${id} 이야기` : `${KINDS[kind]} 이야기`;
  return (
    <>
      <Link href={back.href} className="font-label text-[15px] font-semibold text-muted hover:text-ink">← {back.text}</Link>
      <SectionLabel title="DISCUSSIONE" ko={title} tone="red" />
      <div className="rounded-lg border border-line bg-surface p-5">
        <ThreadView kind={kind as ThreadKind} targetKey={key} title={title} live={kind === "match_live"} />
      </div>
    </>
  );
}
