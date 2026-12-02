// 이름·주소가 정해지면 이 파일만 바꾸면 된다. (이름·부제는 디자인 목업 기준)
export const SITE = {
  name: "ROSSONERI.KR",
  tagline: "Dal 1899 · per i tifosi coreani",
  description: "로쏘네리(AC밀란) 경기·선수·부상·계약·뉴스를 한국어로 모은 비영리 팬 사이트",
  feedbackFormUrl: "[FEEDBACK_FORM_URL]",
  /** 개인정보처리방침 문의 이메일 — 정해지면 여기만 바꾼다 */
  contactEmail: "[CONTACT_EMAIL]",
  /** 동의한 약관 버전 (내용을 바꾸면 올린다) */
  termsVersion: "2026-12-03",
};

export const NAV = [
  { href: "/", label: "오늘" },
  { href: "/players", label: "스쿼드" },
  { href: "/matches", label: "경기 데이터", short: "경기" },
  { href: "/stats", label: "통계" },
  { href: "/formation", label: "포메이션" },
  { href: "/news", label: "뉴스" },
] as const;
