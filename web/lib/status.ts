import type { SquadPlayer } from "./data";
import { plainDate } from "./format";
import { COMPETITION } from "./labels";
import type { Tone } from "@/components/ui";

/**
 * 대회별 경고 누적 징계 규정 (2026-11-23 조사). 경고 수는 퇴장으로 이어지지 않은 경고만 센다.
 *
 * - 유로파리그: 리그 페이즈부터 4장째, 이후 6·8·10…장째 (UEFA 2026/27 규정 63.02(2)).
 *   8강이 끝나면 초기화. 예선(3장째, 이후 홀수)은 밀란이 리그 페이즈부터라 해당 없음.
 * - 세리에A: 5장째, 10장째는 여러 출처로 확인. 이후 15·19·22·24장째, 그 뒤 매 장은
 *   2015년 규정 변경 기사 기준이라 확인이 더 필요하다.
 * - 코파 이탈리아: 2장마다 (1장이면 경고 누적 주의). 16강부터는 초기화되지 않음. 출처가 약함.
 *
 * 한계: 8강 뒤 초기화, 징계를 마친 뒤 넘어가는 경고 같은 예외는 반영하지 않는다
 * (시즌 누적 경고 수만 알기 때문).
 */
export const YELLOW_BAN_RULES: Record<string, (yellows: number) => boolean> = {
  SA: (n) => [5, 10, 15, 19, 22, 24].includes(n) || n > 24,
  EL: (n) => n >= 4 && n % 2 === 0,
  CI: (n) => n >= 2 && n % 2 === 0,
};

/** 다음 경고 한 장이면 징계인 대회 목록 */
export function yellowWarnings(statsByComp: SquadPlayer["statsByComp"]): { code: string; yellows: number }[] {
  return Object.entries(statsByComp)
    .filter(([code, s]) => YELLOW_BAN_RULES[code]?.(s.yellow_cards + 1))
    .map(([code, s]) => ({ code, yellows: s.yellow_cards }));
}

export type PlayerStatus = { tone: Tone; label: string; detail?: string };

/**
 * 결장 분류: 부상 / 컨디션 관리 / 질병 / 징계. 배지 색으로 구분한다.
 * 수집 소스에는 kind(injury·suspension)만 있어서, 사유 문구로 컨디션 관리(피로·회복)와 질병을 가른다.
 */
export type AbsenceType = { key: "injury" | "fitness" | "illness" | "suspension"; label: string; tone: Tone; stamp: "red" | "amber" | "ink" };
const FITNESS = /fatigue|fitness|recovery|rest\b|precaution|load management|tired|overload|condition/i;
const ILLNESS = /\bill\b|illness|fever|flu|influenza|cold|corona|covid|virus|quarantine|sick|stomach/i;

export function absenceType(a: { kind: string; reason: string }): AbsenceType {
  if (a.kind === "suspension") return { key: "suspension", label: "징계", tone: "dark", stamp: "ink" };
  if (FITNESS.test(a.reason)) return { key: "fitness", label: "컨디션 관리", tone: "warn", stamp: "amber" };
  if (ILLNESS.test(a.reason)) return { key: "illness", label: "질병", tone: "info", stamp: "amber" };
  return { key: "injury", label: "부상", tone: "bad", stamp: "red" };
}

export function playerStatus(p: Pick<SquadPlayer, "absence" | "statsByComp">): PlayerStatus {
  if (p.absence) {
    const until = p.absence.until_on ? `${plainDate(p.absence.until_on, false)} 복귀 예정` : "복귀일 미정";
    const t = absenceType(p.absence);
    return { tone: t.key === "injury" || t.key === "suspension" ? "bad" : "warn", label: t.label, detail: until };
  }
  const warns = yellowWarnings(p.statsByComp);
  if (warns.length) {
    return {
      tone: "warn",
      label: "누적경고 주의",
      detail: warns.map((w) => `${COMPETITION[w.code] ?? w.code} ${w.yellows}장`).join(", "),
    };
  }
  return { tone: "good", label: "출전 가능" };
}

/**
 * 다음 경기에 못 뛰는 결장자(out)와, 그 전에 복귀할 것으로 보이는 결장자(back).
 * 홈 히어로의 "결장 N명"과 부상·결장 목록이 이 기준 하나를 쓴다.
 * 복귀 예상일은 현지(이탈리아) 날짜라 킥오프도 로마 시간 날짜로 비교: 복귀일이 경기 날보다 뒤거나 없으면 결장.
 */
export function splitAbsences<T extends { until_on: string | null }>(absences: T[], kickoffAt: string | null | undefined): { out: T[]; back: T[] } {
  if (!kickoffAt) return { out: absences, back: [] };
  const day = new Date(kickoffAt).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  const out = absences.filter((a) => !a.until_on || a.until_on > day);
  return { out, back: absences.filter((a) => !out.includes(a)) };
}
