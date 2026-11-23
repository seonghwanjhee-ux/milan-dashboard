// 대회별 표시 순서와 색. 색은 대회(개체)를 따라가고 순위나 선택에 따라 바뀌지 않는다.
// 차트 팔레트 1~3번 슬롯: 세 색 모두 색각 이상 시뮬레이션에서 서로 구분됨을 검증 (2026-11-23).
// 청록은 흰 배경 대비가 3:1 미만이라 항상 범례·표와 함께 쓴다.

export const COMP_ORDER = ["SA", "EL", "CI", "CL", "UCL3", "SCI"] as const;

export const COMP_COLOR: Record<string, string> = {
  SA: "#2a78d6",   // 파랑
  EL: "#eb6834",   // 주황
  CI: "#1baf7a",   // 청록
  CL: "#eda100",
  UCL3: "#e87ba4",
  SCI: "#6250d6",
};

export const COMP_SHORT: Record<string, string> = {
  SA: "세리에A", EL: "유로파", CI: "코파", CL: "챔스", UCL3: "컨퍼런스", SCI: "수페르코파",
};

export function sortComps<T extends string>(codes: T[]): T[] {
  const idx = (c: string) => {
    const i = (COMP_ORDER as readonly string[]).indexOf(c);
    return i === -1 ? 99 : i;
  };
  return [...codes].sort((a, b) => idx(a) - idx(b));
}
