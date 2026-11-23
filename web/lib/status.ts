import type { SquadPlayer } from "./data";
import { plainDate } from "./format";
import type { Tone } from "@/components/ui";

/**
 * 세리에A 경고 누적 징계가 걸리는 장수 (가정 — 시즌 규정으로 확인 필요).
 * 다음 경고 한 장이면 징계인 선수에게 "누적경고 주의"를 띄운다.
 */
export const YELLOW_SUSPENSION_AT = [5, 10, 14, 17];

export type PlayerStatus = { tone: Tone; label: string; detail?: string };

export function playerStatus(p: Pick<SquadPlayer, "absence" | "stats">): PlayerStatus {
  if (p.absence) {
    const until = p.absence.until_on ? `${plainDate(p.absence.until_on, false)} 복귀 예정` : "복귀일 미정";
    return p.absence.kind === "suspension"
      ? { tone: "bad", label: "징계", detail: until }
      : { tone: "bad", label: "부상", detail: until };
  }
  const yellows = p.stats?.yellow_cards ?? 0;
  if (YELLOW_SUSPENSION_AT.includes(yellows + 1)) {
    return { tone: "warn", label: "누적경고 주의", detail: `경고 ${yellows}장` };
  }
  return { tone: "good", label: "출전 가능" };
}
