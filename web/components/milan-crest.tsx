import { getTeams, MILAN_FD_ID } from "@/lib/data";
import { CrestSlot, TeamCrest } from "./brand";

/**
 * AC밀란 엠블럼 (football-data에서 받아 Storage에 둔 것). 아직 없으면 점선 방패 자리.
 * 빨간 바탕 위에서는 엠블럼 테두리가 묻혀서 흰 바탕(backing)을 깐다.
 */
export async function MilanCrest({ size = 46, backing = false, className = "" }: { size?: number; backing?: boolean; className?: string }) {
  const milan = (await getTeams())[MILAN_FD_ID];
  if (!milan?.crest) return <CrestSlot w={size} h={Math.round(size * 1.2)} tone={backing ? "onRed" : "dark"} className={className} />;
  if (!backing) return <span className={`inline-flex ${className}`}><TeamCrest team={milan} size={size} /></span>;
  return (
    <span className={`inline-flex items-center justify-center rounded-md bg-cream shadow ${className}`} style={{ width: size + 8, height: size + 8 }}>
      <TeamCrest team={milan} size={size} />
    </span>
  );
}
