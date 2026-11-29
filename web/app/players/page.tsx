import type { Metadata } from "next";
import { getSeason, getSquad } from "@/lib/data";
import { SquadTable } from "@/components/dashboard/squad-table";
import { Card, Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "스쿼드" };

export default async function PlayersPage() {
  const season = await getSeason();
  const squad = await getSquad(season);
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <h1 className="sr-only">스쿼드</h1>
      <SectionLabel title="LA ROSA" tone="red" sub={`1군 ${squad.length}명 · ${season}-${String(season + 1).slice(2)} 시즌 · 선수를 누르면 상세 기록`} />
      <Card>
        <SquadTable players={squad} />
      </Card>
    </Container>
  );
}
