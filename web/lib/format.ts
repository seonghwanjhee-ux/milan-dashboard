// 화면 표시용 변환. 시각은 모두 KST로 보여준다.

const KST = "Asia/Seoul";

const dateTimeFmt = new Intl.DateTimeFormat("ko-KR", {
  timeZone: KST, month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
});
const dateFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, month: "numeric", day: "numeric", weekday: "short" });
const fullDateFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, year: "numeric", month: "numeric", day: "numeric" });
const shortDateFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, month: "numeric", day: "numeric" });

/** '2026-11-26T17:45:00+00:00' → '11. 27. (금) 02:45' */
/** "3-5-2 flat" → "3-5-2" */
export function shortFormation(f: string | null): string {
  return f ? f.replace(/\s.*$/, "") : "—";
}

export function kstDateTime(iso: string, timeTbd = false): string {
  return timeTbd ? `${dateFmt.format(new Date(iso))} · 시간 미정` : dateTimeFmt.format(new Date(iso));
}

export function kstFullDate(iso: string): string {
  return fullDateFmt.format(new Date(iso));
}

/** 날짜만 있는 값('2027-02-01')은 시간대 변환 없이 그대로 */
export function plainDate(d: string | null, withYear = true): string {
  if (!d) return "—";
  const [y, m, day] = d.split("-").map(Number);
  return withYear ? `${y}. ${m}. ${day}.` : `${m}. ${day}.`;
}

export function kstShortDate(iso: string): string {
  return shortDateFmt.format(new Date(iso));
}

/** 20000000 → '€20M', 900000 → '€900K', 1250000 → '€1.25M' */
export function euro(value: number | null | undefined): string {
  if (value == null) return "—";
  if (value >= 1_000_000) return `€${trim(value / 1_000_000)}M`;
  if (value >= 1_000) return `€${trim(value / 1_000)}K`;
  return `€${value}`;
}

function trim(n: number): string {
  return n.toFixed(2).replace(/\.?0+$/, "");
}

export function num(value: number | null | undefined, digits = 0): string {
  if (value == null) return "—";
  return value.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function signed(value: number | null | undefined, digits = 0): string {
  if (value == null) return "—";
  const s = num(Math.abs(value), digits);
  return value > 0 ? `+${s}` : value < 0 ? `−${s}` : s;
}

/** 'Mike Maignan' → 'MM' */
export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s-]/gu, "").split(/[\s-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function age(birthDate: string | null, now: Date): number | null {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split("-").map(Number);
  let a = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) a -= 1;
  return a;
}

/**
 * PL식 주급: 세전 연봉(EUR) × 환율 ÷ 52주 → '£151K'. 프리미어리그 보도처럼 세전 주급으로 표시한다.
 */
export function weeklyGbp(grossEur: number | null | undefined, eurToGbp: number | null | undefined): string {
  if (grossEur == null || !eurToGbp) return "—";
  const w = (grossEur * eurToGbp) / 52;
  return w >= 1_000_000 ? `£${trim(w / 1_000_000)}M` : `£${Math.round(w / 1_000)}K`;
}

/** 원화 금액(억 원 단위로 반올림): 9.25M EUR × 1462 → '약 135억 원' */
export function krwEok(eur: number | null | undefined, eurToKrw: number | null | undefined): string {
  if (eur == null || !eurToKrw) return "—";
  const eok = (eur * eurToKrw) / 1e8;
  return `약 ${eok >= 10 ? Math.round(eok) : eok.toFixed(1)}억 원`;
}
