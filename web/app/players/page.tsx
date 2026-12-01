import Link from "next/link";
import type { Metadata } from "next";
import { getFx, getSeason, getSquad, getTransfermarktDate } from "@/lib/data";
import { kstFullDate } from "@/lib/format";
import { SquadTable } from "@/components/dashboard/squad-table";
import { Card, Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "스쿼드" };

export default async function PlayersPage() {
  const season = await getSeason();
  const [squad, tmDate, fx] = await Promise.all([getSquad(season), getTransfermarktDate(), getFx()]);
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <h1 className="sr-only">스쿼드</h1>
      <SectionLabel title="LA ROSA" ko="스쿼드" tone="red" sub={`1군 ${squad.length}명 · ${season}-${String(season + 1).slice(2)} 시즌 · 선수를 누르면 상세 기록`}
        action={<Link href="/compare" className="font-label text-[15px] font-semibold text-muted hover:text-ink">선수 비교 →</Link>} />
      <Card>
        <SquadTable players={squad} minutesAsOf={tmDate ? kstFullDate(tmDate) : null} eurToGbp={fx.GBP} />
      </Card>
    </Container>
  );
}
