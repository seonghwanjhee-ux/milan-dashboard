/**
 * 4단계 지표 계산 (순수 함수). 이미 있는 데이터만 쓴다:
 * 경기 결과·홈원정·상대(matches), 득점·카드 시간(match_events, 위키백과), 선수별 경기 기록(player_match_stats, Transfermarkt — 11/27까지),
 * 라인업 포메이션(match_lineups), 현재 순위(standings), 지난 시즌 리그 결과(league_results).
 * 범위: "SA" = 세리에A만, "ALL" = 전 대회.
 */
import type { Lineup, Match, PaceRow, SeasonEvent, SeasonPlayerMatch, SquadPlayer, StandingRow } from "./data";

export type Scope = "SA" | "ALL";
export const SCOPES: Scope[] = ["SA", "ALL"];
/** 표본이 적어 흐리게 보이는 기준 (출전시간) */
export const MIN_MINUTES = 270;
/** 자동 인사이트를 만드는 최소 경기 수 */
export const MIN_GAMES = 5;

export const inScope = (m: Pick<Match, "competition_code">, s: Scope) => s === "ALL" || m.competition_code === "SA";
const isGoal = (e: SeasonEvent) => e.kind === "goal" || e.kind === "penalty_goal" || e.kind === "own_goal";
const pts = (r: Match["result"]) => (r === "W" ? 3 : r === "D" ? 1 : 0);

export type Record3 = { p: number; w: number; d: number; l: number; gf: number; ga: number };
const empty = (): Record3 => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
function add(r: Record3, m: Match): Record3 {
  r.p++; r.gf += m.milan_goals ?? 0; r.ga += m.opponent_goals ?? 0;
  if (m.result === "W") r.w++; else if (m.result === "D") r.d++; else r.l++;
  return r;
}
export const winPct = (r: Record3) => (r.p ? Math.round((r.w / r.p) * 100) : 0);
export const ppg = (r: Record3) => (r.p ? (r.w * 3 + r.d) / r.p : 0);

/** 끝난 경기 (범위 안) */
export const finishedIn = (matches: Match[], s: Scope) => matches.filter((m) => m.result != null && inScope(m, s));

// ---- 팀 지표 ----------------------------------------------------------------

/** 15분 단위 득실 (45분·90분 추가시간은 그 구간에 넣는다) */
export const BINS = ["1–15", "16–30", "31–45+", "46–60", "61–75", "76–90+"];
export function goalsBy15(matches: Match[], events: SeasonEvent[]): { gf: number[]; ga: number[] } {
  const ids = new Set(matches.map((m) => m.id));
  const gf = Array(6).fill(0), ga = Array(6).fill(0);
  for (const e of events) {
    if (!ids.has(e.match_id) || !isGoal(e)) continue;
    const i = e.minute <= 15 ? 0 : e.minute <= 30 ? 1 : e.minute <= 45 ? 2 : e.minute <= 60 ? 3 : e.minute <= 75 ? 4 : 5;
    (e.side === "milan" ? gf : ga)[i]++;
  }
  return { gf, ga };
}

/** 선제골·선실점 시 성적, 역전승·역전패 */
export function firstGoal(matches: Match[], events: SeasonEvent[]) {
  const scored = empty(), conceded = empty();
  let comebacks = 0, blown = 0, goalless = 0, covered = 0;
  for (const m of matches) {
    const goals = events.filter((e) => e.match_id === m.id && isGoal(e));
    if ((m.milan_goals ?? 0) + (m.opponent_goals ?? 0) === 0) { goalless++; covered++; continue; }
    if (!goals.length) continue;                       // 득점 시간이 없는 경기는 빼고 센다
    covered++;
    if (goals[0].side === "milan") { add(scored, m); if (m.result === "L") blown++; }
    else { add(conceded, m); if (m.result === "W") comebacks++; }
  }
  return { scored, conceded, comebacks, blown, goalless, covered };
}

export function homeAway(matches: Match[]) {
  const home = empty(), away = empty();
  for (const m of matches) add(m.is_home ? home : away, m);
  return { home, away };
}

/** 상대 현재 순위 그룹별 (세리에A만) */
export const RANK_GROUPS = [{ label: "1~6위", lo: 1, hi: 6 }, { label: "7~14위", lo: 7, hi: 14 }, { label: "15~20위", lo: 15, hi: 20 }];
export function byOpponentRank(matches: Match[], table: StandingRow[]) {
  const rank = new Map(table.map((r) => [r.team_fd_id, r.position]));
  return RANK_GROUPS.map((g) => {
    const r = empty();
    for (const m of matches) {
      const pos = m.opponent_fd_id ? rank.get(m.opponent_fd_id) : undefined;
      if (m.competition_code === "SA" && pos != null && pos >= g.lo && pos <= g.hi) add(r, m);
    }
    return { ...g, r };
  });
}

/** '3-5-2 flat', '4-4-2 double 6' → '3-5-2', '4-4-2' */
export const baseFormation = (f: string | null) => (f ? f.split(" ")[0] : null);
export function byFormation(matches: Match[], lineups: Lineup[]) {
  const map = new Map<string, Record3>();
  for (const m of matches) {
    const f = baseFormation(lineups.find((l) => l.match_id === m.id && l.kind === "actual")?.formation ?? null);
    if (!f) continue;
    add(map.get(f) ?? map.set(f, empty()).get(f)!, m);
  }
  return [...map.entries()].map(([formation, r]) => ({ formation, r })).sort((a, b) => b.r.p - a.r.p);
}

/** 남은 리그 일정 난이도: 남은 상대의 현재 평균 순위 (낮을수록 어려움) */
export function remainingSchedule(matches: Match[], table: StandingRow[]) {
  const rank = new Map(table.map((r) => [r.team_fd_id, r.position]));
  const left = matches.filter((m) => m.competition_code === "SA" && m.result == null && m.status !== "POSTPONED");
  const ranks = left.map((m) => (m.opponent_fd_id ? rank.get(m.opponent_fd_id) : undefined)).filter((x): x is number => x != null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  return {
    games: left.length,
    avg: avg(ranks),
    next5: avg(ranks.slice(0, 5)),
    top6: ranks.filter((r) => r <= 6).length,
    leagueAvg: (table.length + 1) / 2,
  };
}

/** 지난 시즌 같은 라운드 승점과 비교 */
export function paceVsLastSeason(now: PaceRow[], last: PaceRow[]) {
  const cur = now.at(-1);
  if (!cur) return null;
  const prev = last.find((r) => r.matchday === cur.matchday) ?? null;
  return { matchday: cur.matchday, points: cur.points, lastPoints: prev?.points ?? null, diff: prev ? cur.points - prev.points : null };
}

// ---- 선수 지표 --------------------------------------------------------------

/** 선수별 경기 기록이 있는 경기 (Transfermarkt 차단 전까지) */
export function coveredMatches(matches: Match[], pms: SeasonPlayerMatch[]) {
  const ids = new Set(pms.map((r) => r.match_id));
  return matches.filter((m) => ids.has(m.id));
}

export type PlayerImpact = {
  player_id: number; games: number; record: Record3; minutes: number;
  on: { gf: number; ga: number; minutes: number }; off: { gf: number; ga: number; minutes: number };
  /** 90분당 득실차 (뛸 때 − 안 뛸 때). 안 뛴 시간이 없으면 null */
  onPer90: number | null; offPer90: number | null; small: boolean;
};

/**
 * 출전 시 팀 성적과 온/오프 득실. 선수별 경기 기록이 있는 경기만 쓴다.
 * 그라운드에 있던 구간: 선발 0분~교체 아웃(없으면 끝), 교체 투입 분~(교체 아웃/끝). 그 구간의 골을 '뛸 때'로 센다.
 * 한 경기 90분으로 계산 (추가시간 제외).
 */
export function playerImpact(playerId: number, matches: Match[], pms: SeasonPlayerMatch[], events: SeasonEvent[]): PlayerImpact {
  const rows = pms.filter((r) => r.player_id === playerId);
  const covered = coveredMatches(matches, pms);
  const record = empty();
  const on = { gf: 0, ga: 0, minutes: 0 }, off = { gf: 0, ga: 0, minutes: 0 };
  for (const m of covered) {
    const r = rows.find((x) => x.match_id === m.id);
    const played = r?.participation === "played";
    const goals = events.filter((e) => e.match_id === m.id && isGoal(e));
    if (played) add(record, m);
    const from = played ? (r!.started ? 0 : r!.sub_on_minute ?? 0) : 999;
    const to = played ? (r!.sub_off_minute ?? 999) : 999;
    const mins = played ? Math.min(90, r!.minutes ?? 0) : 0;
    on.minutes += mins; off.minutes += 90 - mins;
    for (const g of goals) {
      const side = g.minute >= from && g.minute < to ? on : off;
      if (g.side === "milan") side.gf++; else side.ga++;
    }
  }
  const per90 = (x: { gf: number; ga: number; minutes: number }) => (x.minutes >= 90 ? ((x.gf - x.ga) / x.minutes) * 90 : null);
  return {
    player_id: playerId, games: record.p, record, minutes: on.minutes, on, off,
    onPer90: per90(on), offPer90: per90(off), small: on.minutes < MIN_MINUTES,
  };
}

/** 최근 5경기(선수별 기록이 있는 경기 중) 출전시간 — 안 뛴 경기는 0 */
export function recentMinutes(playerId: number, matches: Match[], pms: SeasonPlayerMatch[]) {
  return coveredMatches(matches.filter((m) => m.result != null), pms).slice(-5).map((m) => {
    const r = pms.find((x) => x.match_id === m.id && x.player_id === playerId);
    return { match: m, minutes: r?.participation === "played" ? r.minutes ?? 0 : 0, status: r?.participation ?? "not in squad" };
  });
}

/** 선발/교체 비율 (시즌 기록 기준) */
export function startShare(s: { appearances: number; subs_on?: number | null } | null | undefined) {
  if (!s || !s.appearances) return null;
  const subs = s.subs_on ?? 0;
  return { starts: s.appearances - subs, subs, pct: Math.round(((s.appearances - subs) / s.appearances) * 100) };
}

/** 기록 달성 카운트다운: 다음 기준까지 1골(1도움, 2경기) 남은 선수 */
const MILESTONES = { goals: [5, 10, 15, 20, 25, 30], assists: [5, 10, 15], appearances: [10, 20, 30, 40, 50] };
export function countdowns(squad: SquadPlayer[]) {
  const out: { player: SquadPlayer; text: string; left: number }[] = [];
  for (const p of squad) {
    const t = p.total;
    if (!t) continue;
    const name = p.name_ko ?? p.name.split(" ").at(-1)!;
    const check = (v: number, list: number[], within: number, unit: string, what: string) => {
      const next = list.find((x) => x > v);
      if (next != null && next - v <= within) out.push({ player: p, left: next - v, text: `${name}, 시즌 ${what} ${next}${unit}까지 ${next - v}${unit}` });
    };
    check(t.goals, MILESTONES.goals, 1, "골", "");
    check(t.assists, MILESTONES.assists, 1, "도움", "");
    check(t.appearances, MILESTONES.appearances, 2, "경기", "출장");
  }
  return out.map((c) => ({ ...c, text: c.text.replace("시즌  ", "시즌 ") })).sort((a, b) => a.left - b.left);
}

// ---- 자동 인사이트 -----------------------------------------------------------

export type Insight = { text: string; scope: Scope; games: number };

/**
 * 데이터에서 한 줄 문장을 만든다. 표본이 MIN_GAMES 경기 미만이면 만들지 않는다.
 * 홈에는 날짜로 돌려가며 하루 1~2개.
 */
export function insights(matches: Match[], events: SeasonEvent[], pms: SeasonPlayerMatch[], squad: SquadPlayer[], lineups: Lineup[]): Insight[] {
  const out: Insight[] = [];
  for (const scope of SCOPES) {
    const fin = finishedIn(matches, scope);
    const label = scope === "SA" ? "리그" : "전 대회";
    // 선발 경기 승률 (뚜렷하게 높거나 낮을 때)
    const covered = coveredMatches(fin, pms);
    for (const p of squad) {
      const started = covered.filter((m) => pms.some((r) => r.match_id === m.id && r.player_id === p.id && r.started));
      if (started.length < MIN_GAMES) continue;
      const rec = started.reduce((r, m) => add(r, m), empty());
      const pct = winPct(rec);
      if (pct >= 70 || pct <= 30) {
        out.push({ scope, games: rec.p, text: `${p.name_ko ?? p.name} 선발 ${label} 경기 승률 ${pct}% (${rec.p}경기 ${rec.w}승 ${rec.d}무 ${rec.l}패)` });
      }
    }
    // 선제골
    const fg = firstGoal(fin, events);
    if (fg.scored.p >= MIN_GAMES) out.push({ scope, games: fg.scored.p, text: `선제골을 넣은 ${label} 경기 ${fg.scored.w}승 ${fg.scored.d}무 ${fg.scored.l}패` });
    if (fg.conceded.p >= MIN_GAMES) out.push({ scope, games: fg.conceded.p, text: `먼저 실점한 ${label} 경기 ${fg.conceded.w}승 ${fg.conceded.d}무 ${fg.conceded.l}패 · 역전승 ${fg.comebacks}번` });
    // 골이 가장 많이 나온 시간대
    if (fin.length >= MIN_GAMES) {
      const { gf, ga } = goalsBy15(fin, events);
      const i = gf.indexOf(Math.max(...gf));
      if (gf[i] > 0) out.push({ scope, games: fin.length, text: `${label} 득점이 가장 많은 시간대는 ${BINS[i]}분 (${gf[i]}골)` });
      const j = ga.indexOf(Math.max(...ga));
      if (ga[j] > 0) out.push({ scope, games: fin.length, text: `${label} 실점이 가장 많은 시간대는 ${BINS[j]}분 (${ga[j]}골)` });
    }
    // 홈·원정
    const ha = homeAway(fin);
    for (const [name, r] of [["홈", ha.home], ["원정", ha.away]] as const) {
      if (r.p >= MIN_GAMES) out.push({ scope, games: r.p, text: `${label} ${name} ${r.p}경기 ${r.w}승 ${r.d}무 ${r.l}패 · 경기당 승점 ${ppg(r).toFixed(1)}` });
    }
    // 포메이션
    for (const f of byFormation(fin, lineups)) {
      if (f.r.p >= MIN_GAMES) out.push({ scope, games: f.r.p, text: `${f.formation}로 나선 ${label} ${f.r.p}경기 승률 ${winPct(f.r)}%` });
    }
  }
  return out;
}

export const pointsOf = (m: Match) => pts(m.result);
