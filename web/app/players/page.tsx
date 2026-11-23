import type { Metadata } from "next";
import { getSeason, getSquad } from "@/lib/data";
import { SquadTable } from "@/components/dashboard/squad-table";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "선수" };

export default async function PlayersPage() {
  const season = await getSeason();
  const squad = await getSquad(season);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold tracking-tight">선수 <span className="text-base font-normal text-muted">1군 {squad.length}명</span></h1>
      <Card>
        <SquadTable players={squad} />
      </Card>
    </div>
  );
}
