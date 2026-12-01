import type { Metadata } from "next";
import { Suspense } from "react";
import { getMatches, getSeason, getSquad } from "@/lib/data";
import { decodeLineup } from "@/lib/formation";
import { injuryKo, POSITION_ABBR } from "@/lib/labels";
import type { BuilderPlayer } from "@/components/formation/builder";
import { FanLineupVote } from "@/components/formation/fan-lineup";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "내 포메이션" };

export default function FormationPage(props: PageProps<"/formation">) {
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <h1 className="sr-only">내 포메이션</h1>
      <SectionLabel title="LA MIA FORMAZIONE" ko="내 포메이션" tone="red" sub="내가 감독이라면? 선발 11명을 골라 링크·이미지로 공유하고, 다음 경기 팬 투표에 낼 수 있어요" />
      <Suspense fallback={<p className="py-16 text-center font-label text-lg text-muted">불러오는 중…</p>}>
        <Builder searchParams={props.searchParams} />
      </Suspense>
    </Container>
  );
}

async function Builder({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const season = await getSeason();
  const [squad, matches, sp] = await Promise.all([getSquad(season), getMatches(season), searchParams]);
  const next = matches.find((m) => m.result == null && m.status !== "POSTPONED");
  const players: BuilderPlayer[] = squad.map((p) => ({
    id: p.id, name: p.name_ko ?? (p.name.includes(" ") ? p.name.split(" ").slice(1).join(" ") : p.name), shirt: p.shirt_number, group: p.position_group,
    pos: p.position ? POSITION_ABBR[p.position] ?? p.position : "—", minutes: p.total?.minutes ?? 0,
    unavailable: p.absence ? (p.absence.kind === "suspension" ? "징계" : injuryKo(p.absence.reason)) : null,
  }));
  // 공유 링크(?f=4-3-3&p=...)로 들어오면 그 배치로 시작
  const query = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const initial = decodeLineup(query.toString(), new Set(players.map((p) => p.id)));
  return <FanLineupVote players={players} next={next ? { id: next.id, label: next.opponent_name } : null} initial={initial} />;
}
