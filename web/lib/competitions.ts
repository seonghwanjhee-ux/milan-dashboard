// 대회별 표시 순서와 색. 색은 대회(개체)를 따라가고 순위나 선택에 따라 바뀌지 않는다.
// 차트 팔레트 1~3번 슬롯의 어두운 화면용 단계. 패널 배경(#141414) 기준으로 색각 이상 구분·
// 대비 3:1 이상을 검증했다 (2026-11-29, 최악 쌍 ΔE 9.4).

export const COMP_ORDER = ["SA", "EL", "CI", "CL", "UCL3", "SCI"] as const;

export const COMP_COLOR: Record<string, string> = {
  SA: "#3987e5",   // 파랑
  EL: "#d95926",   // 주황
  CI: "#199e70",   // 청록
  CL: "#c98500",
  UCL3: "#d55181",
  SCI: "#9085e9",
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
