// 포메이션 배치 계산 (내 포메이션 만들기·팬 예상 라인업 투표에서 같이 쓴다).
// 좌표는 경기장 %: x 0=왼쪽 100=오른쪽, y 0=상대 골문 100=우리 골문. 같은 줄 안에서 첫 칸이 오른쪽.

export const FORMATIONS = ["4-3-3", "4-2-3-1", "4-4-2", "4-4-1-1", "4-3-1-2", "3-5-2", "3-4-2-1", "3-4-3", "5-3-2"] as const;
export type Formation = (typeof FORMATIONS)[number];

export type Slot = { x: number; y: number; group: "GK" | "DF" | "MF" | "FW" };

export function isFormation(f: string | null | undefined): f is Formation {
  return !!f && (FORMATIONS as readonly string[]).includes(f);
}

/** "4-2-3-1" → 11칸 (골키퍼부터, 줄 안에서는 오른쪽부터) */
export function formationSlots(f: Formation): Slot[] {
  const lines = f.split("-").map(Number);
  const slots: Slot[] = [{ x: 50, y: 88, group: "GK" }];
  lines.forEach((count, li) => {
    const y = Math.round(70 - (li * 56) / (lines.length - 1));
    const group = li === 0 ? "DF" : li === lines.length - 1 ? "FW" : "MF";
    for (let j = 0; j < count; j++) slots.push({ x: Math.round(100 - ((j + 1) * 100) / (count + 1)), y, group });
  });
  return slots;
}

/** 공유 주소: ?f=4-3-3&p=16,5,13,...  (빈 칸은 0) */
export function encodeLineup(f: Formation, picks: (number | null)[]): string {
  return `f=${f}&p=${picks.map((p) => p ?? 0).join(",")}`;
}

export function decodeLineup(search: string, validIds: Set<number>): { f: Formation; picks: (number | null)[] } | null {
  const q = new URLSearchParams(search);
  const f = q.get("f");
  if (!isFormation(f)) return null;
  const raw = (q.get("p") ?? "").split(",").map((x) => Number(x));
  const seen = new Set<number>();
  const picks = Array.from({ length: 11 }, (_, i) => {
    const id = raw[i];
    if (!id || !validIds.has(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
  return { f, picks };
}
