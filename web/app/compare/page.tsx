import type { Metadata } from "next";
import { Suspense } from "react";
import { getMatches, getSeason, getSeasonEvents, getSeasonPlayerMatches, getSquad, type SeasonStats, type SquadPlayer } from "@/lib/data";
import { finishedIn, playerImpact, ppg, SCOPES, startShare, winPct, type Scope } from "@/lib/metrics";
import { CompareView, type ComparePlayer } from "@/components/compare/compare-view";
import { ScopeToggle } from "@/components/scope";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "선수 비교" };

export default async function ComparePage() {
  const season = await getSeason();
  const [squad, matches, events, pms] = await Promise.all([getSquad(season), getMatches(season), getSeasonEvents(season), getSeasonPlayerMatches(season)]);
  const statsOf = (p: SquadPlayer, s: Scope): SeasonStats | null => (s === "SA" ? p.statsByComp.SA ?? null : p.total);

  // 범위별 지표를 미리 계산해 브라우저로 넘긴다 (선수 고르기는 브라우저에서)
  const players: ComparePlayer[] = squad.map((p) => ({
    id: p.id, name: p.name_ko ?? p.name, shirt: p.shirt_number, group: p.position_group ?? "FW",
    photo: p.photo?.url ?? null, age: p.age, salary: p.salary_net_eur, contract: p.contract_until?.slice(0, 4) ?? null,
    byScope: Object.fromEntries(SCOPES.map((s) => {
      const st = statsOf(p, s);
      const share = startShare(st);
      const i = playerImpact(p.id, finishedIn(matches, s), pms, events);
      return [s, {
        appearances: st?.appearances ?? 0, minutes: st?.minutes ?? 0, goals: st?.goals ?? 0, assists: st?.assists ?? 0,
        ga90: st && st.minutes >= 90 ? ((st.goals + st.assists) / st.minutes) * 90 : null,
        yellow: st?.yellow_cards ?? 0, startPct: share?.pct ?? null,
        winPct: i.games ? winPct(i.record) : null, ppg: i.games ? ppg(i.record) : null, onPer90: i.small ? null : i.onPer90,
      }];
    })) as ComparePlayer["byScope"],
  }));

  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <SectionLabel title="CONFRONTO" ko="선수 비교" tone="red" scope={<ScopeToggle />} sub="두 선수를 골라 지표를 나란히 · 처음엔 같은 포지션끼리" />
      <Suspense fallback={<p className="py-16 text-center text-muted">불러오는 중…</p>}>
        <CompareView players={players} />
      </Suspense>
      <p className="text-xs text-muted">
        출전 시 승률·승점·득실차: 11/27까지 경기 기준 (Transfermarkt 차단) · 득실차는 270분 이상 · 연봉: 언론 추정치(세후)
      </p>
    </Container>
  );
}
