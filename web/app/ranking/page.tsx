import type { Metadata } from "next";
import { RankingTable } from "@/components/community/pages";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "예측 랭킹" };

export default function RankingPage() {
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <SectionLabel title="CLASSIFICA" ko="승부 예측 랭킹" tone="red" sub="로그인한 상태로 한 예측만 · 정확한 스코어 3점, 승무패 적중 1점" />
      <RankingTable />
    </Container>
  );
}
