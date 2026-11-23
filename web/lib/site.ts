// 이름·주소가 정해지면 이 파일만 바꾸면 된다.
export const SITE = {
  name: "[PROJECT_NAME]",
  description: "AC밀란 경기·선수·부상·계약·시장가치·뉴스를 한국어로 모은 비영리 팬 대시보드",
  feedbackFormUrl: "[FEEDBACK_FORM_URL]",
};

export const NAV = [
  { href: "/", label: "대시보드" },
  { href: "/players", label: "선수" },
  { href: "/matches", label: "경기" },
  { href: "/news", label: "뉴스" },
] as const;
