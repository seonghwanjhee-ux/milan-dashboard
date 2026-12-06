// 한국어 표기 사전. 모르는 값은 원문 그대로 보여준다.

export const POSITION_GROUP: Record<string, string> = {
  GK: "골키퍼", DF: "수비수", MF: "미드필더", FW: "공격수",
};

export const POSITION: Record<string, string> = {
  Goalkeeper: "골키퍼",
  "Centre-Back": "센터백", "Left-Back": "레프트백", "Right-Back": "라이트백",
  "Defensive Midfield": "수비형 미드필더", "Central Midfield": "중앙 미드필더",
  "Attacking Midfield": "공격형 미드필더", "Left Midfield": "왼쪽 미드필더", "Right Midfield": "오른쪽 미드필더",
  "Left Winger": "왼쪽 윙어", "Right Winger": "오른쪽 윙어",
  "Centre-Forward": "센터 포워드", "Second Striker": "세컨드 스트라이커",
};

export const COMPETITION: Record<string, string> = {
  SA: "세리에A", EL: "유로파리그", CI: "코파 이탈리아", CL: "챔피언스리그",
  UCL3: "컨퍼런스리그", SCI: "수페르코파",
};

export const STAGE: Record<string, string> = {
  "Group Stage": "리그 페이즈", "League phase": "리그 페이즈", "Round of 16": "16강", "Quarter-Finals": "8강",
  "Semi-Finals": "4강", Final: "결승", "Knockout round play-offs": "플레이오프", "Round of 32": "32강",
};

// Transfermarkt 부상 사유 (자주 나오는 것부터)
const INJURY: Record<string, string> = {
  "hamstring strain": "햄스트링 부상", "hamstring injury": "햄스트링 부상",
  "muscle injury": "근육 부상", "muscle fatigue": "근육 피로", "muscular problems": "근육 문제",
  "ankle surgery": "발목 수술", "ankle injury": "발목 부상", "sprained ankle": "발목 염좌",
  "knee injury": "무릎 부상", "knee surgery": "무릎 수술", "knee bruise": "무릎 타박상",
  "cruciate ligament tear": "십자인대 파열", "torn cruciate ligament": "십자인대 파열",
  "shoulder injury": "어깨 부상", "hip flexor problems": "고관절 굴곡근 부상", "hip injury": "고관절 부상",
  "calf problems": "종아리 부상", "calf injury": "종아리 부상", "calf muscle tear": "종아리 근육 파열",
  "thigh problems": "허벅지 부상", "adductor injury": "내전근 부상", "groin injury": "사타구니 부상",
  "back injury": "허리 부상", "foot injury": "발 부상", "toe injury": "발가락 부상",
  "head injury": "머리 부상", "concussion": "뇌진탕", "finger injury": "손가락 부상", "wrist injury": "손목 부상",
  "fracture": "골절", "broken cheekbone": "광대뼈 골절", "broken nose": "코뼈 골절", "broken foot": "발 골절",
  "metatarsal fracture": "중족골 골절", "rib injury": "갈비뼈 부상", "abdominal problems": "복부 부상",
  "pubalgia": "치골염", "achilles tendon problems": "아킬레스건 부상", "torn muscle fibre": "근섬유 파열",
  "muscle tear": "근육 파열", "strain": "근육 염좌", "bruise": "타박상", "inflammation": "염증", "illness": "질병", "ill": "질병", "virus": "바이러스 감염", "flu": "독감", "covid-19": "코로나19",
  "unknown injury": "부상 (부위 미상)", "knock": "가벼운 부상", "fitness": "컨디션 관리",
  "red card suspension": "퇴장 징계", "yellow card suspension": "경고 누적 징계", "suspension": "징계",
};

// 정확히 맞는 사전이 없을 때 부위·종류 단어로 대략 옮긴다 (앞에 있을수록 우선)
const INJURY_KEYWORDS: [RegExp, string][] = [
  [/corona|covid/, "코로나19"], [/quarantine/, "격리"], [/influenza|flu\b|fever|cold\b|tonsil|ill|virus|infection/, "질병"],
  [/suspen|red card|yellow card/, "징계"],
  [/cruciate/, "십자인대 부상"], [/meniscus/, "반월판 부상"], [/ligament/, "인대 부상"],
  [/tendin|tendon/, "건염"], [/fitness|recovery|not fully fit|conditioning/, "컨디션 관리"], [/long[- ]term/, "장기 부상"],
  [/fracture|broken/, "골절"], [/surgery|operation/, "수술"], [/hernia/, "탈장"],
  [/hamstring/, "햄스트링 부상"], [/adductor/, "내전근 부상"], [/groin|pubic|pubalgia/, "사타구니 부상"],
  [/calf/, "종아리 부상"], [/thigh|quadriceps/, "허벅지 부상"], [/achilles/, "아킬레스건 부상"],
  [/knee/, "무릎 부상"], [/ankle/, "발목 부상"], [/foot|toe|metatars/, "발 부상"], [/hip/, "고관절 부상"],
  [/back|lumbar/, "허리 부상"], [/shoulder/, "어깨 부상"], [/head|concussion|face|nose|cheek/, "머리·얼굴 부상"],
  [/hand|finger|wrist|metacarp/, "손 부상"], [/rib|abdom/, "몸통 부상"],
  [/muscle|muscular|fiber|fibre|contracture|strain/, "근육 부상"], [/bruise|knock/, "타박상"],
  [/physical|problem|discomfort/, "몸 상태 문제"],
];

export function injuryKo(reason: string): string {
  const r = reason.trim().toLowerCase();
  if (INJURY[r]) return INJURY[r];
  // 사전에도 없는 영어 사유는 화면에 영어로 두지 않고 "부상"으로
  return INJURY_KEYWORDS.find(([re]) => re.test(r))?.[1] ?? (/^[a-z0-9 .,'()-]+$/.test(r) ? "부상" : reason);
}

export const CREDIBILITY: Record<string, { label: string; tone: "good" | "info" | "warn" }> = {
  official: { label: "공식", tone: "good" },
  reliable: { label: "유력", tone: "info" },
  rumor: { label: "루머", tone: "warn" },
};

export const TOPIC: Record<string, string> = {
  official: "공식 발표", transfer: "이적", injury: "부상", match: "경기", interview: "인터뷰", other: "기타",
};

export const SOURCE: Record<string, string> = {
  transfermarkt: "Transfermarkt", football_data: "football-data.org", understat: "Understat", rss: "뉴스",
};

// 디자인(Rossonero) 용 이탈리아어 표기·포지션 약어
export const COMPETITION_IT: Record<string, string> = {
  SA: "Serie A", EL: "Europa League", CI: "Coppa Italia", CL: "Champions League",
  UCL3: "Conference League", SCI: "Supercoppa Italiana",
};

export const STAGE_IT: Record<string, string> = {
  "Group Stage": "Fase campionato", "League phase": "Fase campionato", "Knockout round play-offs": "Spareggi",
  "Round of 32": "Sedicesimi", "Round of 16": "Ottavi", "Quarter-Finals": "Quarti", "Semi-Finals": "Semifinale", Final: "Finale",
};

export const POSITION_ABBR: Record<string, string> = {
  Goalkeeper: "GK", "Centre-Back": "CB", "Left-Back": "LB", "Right-Back": "RB",
  "Defensive Midfield": "CDM", "Central Midfield": "CM", "Attacking Midfield": "CAM",
  "Left Midfield": "LM", "Right Midfield": "RM", "Left Winger": "LW", "Right Winger": "RW",
  "Centre-Forward": "ST", "Second Striker": "SS",
};

/** '13라운드' 또는 '16강' */
export function roundLabel(m: { matchday: number | null; stage: string | null }): string {
  if (m.matchday) return `${m.matchday}라운드`;
  return m.stage ? STAGE[m.stage] ?? m.stage : "";
}
