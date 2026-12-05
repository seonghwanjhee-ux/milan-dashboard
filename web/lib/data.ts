import "server-only";
import { cacheLife } from "next/cache";
import { supabase } from "./supabase";

// 모든 조회는 캐시한다. 수집이 하루 4회·뉴스 12분 간격이라 'minutes'(1분 후 재검증)면 충분.

export const MILAN_FD_ID = 98;

/** 시즌 시작 연도. 7월부터 새 시즌 (수집기와 같은 규칙, KST 기준) */
export function currentSeason(now = new Date()): number {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  return kst.getUTCMonth() + 1 >= 7 ? kst.getUTCFullYear() : kst.getUTCFullYear() - 1;
}

/** 현재 시각에 기대는 값은 캐시 함수 안에서만 계산한다 (Cache Components 규칙) */
export async function getSeason(): Promise<number> {
  "use cache";
  cacheLife("hours");
  return currentSeason();
}

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what} 조회 실패: ${res.error.message}`);
  return res.data as T;
}

// ---------- 타입 ----------

export type Match = {
  id: number;
  competition_code: string;
  competition_name: string;
  matchday: number | null;
  stage: string | null;
  kickoff_at: string;
  kickoff_time_tbd: boolean;
  status: string;
  is_home: boolean;
  opponent_name: string;
  opponent_fd_id: number | null;
  milan_goals: number | null;
  opponent_goals: number | null;
  result: "W" | "D" | "L" | null;
  xg_for: number | null;
  xg_against: number | null;
};

export type Absence = {
  kind: "injury" | "suspension";
  reason: string;
  started_on: string;
  until_on: string | null;
  games_missed: number | null;
  is_current: boolean;
  /** transfermarkt = 이전 수집분, news = 뉴스 기사에서 뽑은 것 */
  source?: "transfermarkt" | "news";
  source_url?: string | null;
};

export type SeasonStats = {
  appearances: number; minutes: number; goals: number; assists: number;
  yellow_cards: number; second_yellow_cards: number; red_cards: number;
  /** 교체로 들어간 경기 수 (선발/교체 비율용) */
  subs_on: number;
};

const STAT_KEYS: (keyof SeasonStats)[] = ["appearances", "minutes", "goals", "assists", "yellow_cards", "second_yellow_cards", "red_cards", "subs_on"];

export function sumStats(list: SeasonStats[]): SeasonStats | null {
  if (list.length === 0) return null;
  return Object.fromEntries(STAT_KEYS.map((k) => [k, list.reduce((s, x) => s + (x[k] ?? 0), 0)])) as SeasonStats;
}

/** 선수 사진 (Wikimedia Commons, 라이선스·작가 함께 표시) */
export type Photo = { url: string; author: string | null; license: string; license_url: string | null; original_url: string };
type PhotoRow = { storage_path: string; author: string | null; license: string; license_url: string | null; original_url: string } | null;
const PHOTO_SELECT = "player_images(storage_path,author,license,license_url,original_url)";

/** Storage 공개 버킷 주소 */
export function publicImageUrl(bucket: string, path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}

// 선수당 사진은 하나(player_id가 기본키)라 객체로 오지만, 배열로 와도 첫 장을 쓴다
function toPhoto(value: PhotoRow | NonNullable<PhotoRow>[]): Photo | null {
  const row = Array.isArray(value) ? value[0] : value;
  // storage_path 가 비어 있으면 "사진 뺌" (등번호 카드로 보여준다)
  if (!row || !row.storage_path) return null;
  const { storage_path, ...rest } = row;
  return { url: publicImageUrl("player-photos", storage_path), ...rest };
}

export type SquadPlayer = {
  id: number;
  name: string;
  name_ko: string | null;
  position: string | null;
  position_group: "GK" | "DF" | "MF" | "FW" | null;
  shirt_number: number | null;
  birth_date: string | null;
  nationality: string | null;
  contract_until: string | null;
  age: number | null;
  /** 대회 코드(SA·EL·CI…) → 이번 시즌 기록. 기록이 없는 대회는 빠짐 */
  statsByComp: Record<string, SeasonStats>;
  /** 대회별 합. 대회별 합 = Transfermarkt 전체 대회 기록임을 수집 때 확인함 */
  total: SeasonStats | null;
  /** xG는 세리에A만 (Understat) */
  xg: { xg: number | null; xa: number | null } | null;
  absence: Pick<Absence, "kind" | "reason" | "until_on"> | null;
  market_value_eur: number | null;
  /** 이번 시즌 연봉 추정치 (언론 보도). 세후 = 이탈리아식, 세전 = PL식 주급 환산용 */
  salary_net_eur: number | null;
  salary_gross_eur: number | null;
  photo: Photo | null;
};

export type StandingRow = {
  team_fd_id: number; team_name: string; position: number; played: number; won: number; draw: number;
  lost: number; goals_for: number; goals_against: number; points: number;
};

export type Standings = {
  snapshotDate: string | null;
  matchday: number | null;
  table: StandingRow[];
  milan: StandingRow | null;
  /** 지난 라운드 대비 순위 변화 (양수 = 상승). 비교할 스냅샷이 없으면 null */
  positionChange: number | null;
};

export type NewsItem = {
  id: number; title: string; url: string; published_at: string; summary_ko: string | null;
  credibility: "official" | "reliable" | "rumor"; topics: string[]; source_name: string;
  cited_reporter: string | null; importance: number | null; story_key: string | null;
  players: { id: number; name: string; name_ko: string | null }[];
  /** 같은 소식을 다룬 다른 기사 (대표가 아닌 것) */
  related: { source_name: string; url: string }[];
};

// ---------- 조회 ----------

/** 소스별 마지막 성공 수집 시각 */
export async function getLastUpdated(): Promise<{ source: string; finishedAt: string }[]> {
  "use cache";
  cacheLife("minutes");
  const rows = must(await supabase.from("job_runs")
    .select("source,status,finished_at")
    .in("status", ["success", "partial"])
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(100), "실행 이력") as { source: string; finished_at: string }[];
  const seen = new Map<string, string>();
  for (const r of rows) if (r.source && !seen.has(r.source)) seen.set(r.source, r.finished_at);
  return [...seen].map(([source, finishedAt]) => ({ source, finishedAt }));
}

const MATCH_COLUMNS =
  "id,competition_code,competition_name,matchday,stage,kickoff_at,kickoff_time_tbd,status,is_home,opponent_name,opponent_fd_id,milan_goals,opponent_goals,result,xg_for,xg_against";

export async function getMatches(season: number): Promise<Match[]> {
  "use cache";
  cacheLife("minutes");
  return must(await supabase.from("matches").select(MATCH_COLUMNS)
    .eq("season", season).order("kickoff_at"), "경기") as Match[];
}

export type MatchOverview = {
  next: Match | null;
  recent: Match[];
  /** 세리에A 끝난 경기의 xG 합. Understat 복구 전에는 null */
  xgFor: number | null;
  xgAgainst: number | null;
  goalsFor: number;
  goalsAgainst: number;
  /** 다음 경기까지 남은 날 (KST 날짜 기준, 오늘이면 0) */
  daysToNext: number | null;
  /** 세리에A 끝난 경기 xG (최근 8경기, Understat 복구 전에는 빈 배열) */
  xgSeries: { label: string; opponent: string; xgFor: number; xgAgainst: number }[];
  /** 경기 주기: 홈 구성·히어로 문구를 이걸로 바꾼다 */
  phase: MatchPhase;
};

/**
 * - today : 오늘(KST) 경기가 있음
 * - post  : 지난 경기 킥오프 뒤 26시간 안 (경기 끝나고 약 24시간)
 * - pre   : 다음 경기 킥오프 48시간 전부터
 * - mercato: 이적시장 기간 (1/2~2/2, 7/1~9/1) — 경기 앞뒤가 아닐 때만
 * - normal: 그 밖
 */
export type MatchPhase = { kind: "today" | "post" | "pre" | "mercato" | "normal"; hoursToKickoff: number | null };

function matchPhase(now: number, next: Match | null, last: Match | undefined): MatchPhase {
  const hoursToKickoff = next ? (new Date(next.kickoff_at).getTime() - now) / 3600_000 : null;
  if (next && kstDay(new Date(next.kickoff_at).getTime()) === kstDay(now)) return { kind: "today", hoursToKickoff };
  if (last && now - new Date(last.kickoff_at).getTime() <= 26 * 3600_000) return { kind: "post", hoursToKickoff };
  if (hoursToKickoff != null && hoursToKickoff <= 48) return { kind: "pre", hoursToKickoff };
  const d = new Date(now + 9 * 3600_000);
  const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  if ((md >= 102 && md <= 202) || (md >= 701 && md <= 901)) return { kind: "mercato", hoursToKickoff };
  return { kind: "normal", hoursToKickoff };
}

function ageOn(birth: string | null, now: Date): number | null {
  if (!birth) return null;
  const [y, m, d] = birth.split("-").map(Number);
  const before = now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d);
  return now.getUTCFullYear() - y - (before ? 1 : 0);
}

const kstDay = (ms: number) => Math.floor((ms + 9 * 3600_000) / 86_400_000);

export async function getMatchOverview(season: number): Promise<MatchOverview> {
  "use cache";
  cacheLife("minutes");
  const matches = await getMatches(season);
  // 경기가 끝나고 결과가 들어오기 전(유로파리그는 다음 날 새벽)까지 3시간은 다음 경기로 둔다
  const cutoff = Date.now() - 3 * 3600_000;
  const next = matches.find((m) => m.result == null && m.status !== "FINISHED"
    && !["POSTPONED", "CANCELLED", "SUSPENDED"].includes(m.status)
    && new Date(m.kickoff_at).getTime() > cutoff) ?? null;
  const finished = matches.filter((m) => m.result != null);
  const league = finished.filter((m) => m.competition_code === "SA");
  const withXg = league.filter((m) => m.xg_for != null && m.xg_against != null);
  return {
    next,
    recent: finished.slice(-5),
    xgFor: withXg.length ? withXg.reduce((s, m) => s + Number(m.xg_for), 0) : null,
    xgAgainst: withXg.length ? withXg.reduce((s, m) => s + Number(m.xg_against), 0) : null,
    goalsFor: league.reduce((s, m) => s + (m.milan_goals ?? 0), 0),
    goalsAgainst: league.reduce((s, m) => s + (m.opponent_goals ?? 0), 0),
    daysToNext: next ? kstDay(new Date(next.kickoff_at).getTime()) - kstDay(Date.now()) : null,
    xgSeries: withXg.slice(-8).map((m) => ({
      label: m.matchday ? `G${m.matchday}` : "", opponent: m.opponent_name,
      xgFor: Number(m.xg_for), xgAgainst: Number(m.xg_against),
    })),
    phase: matchPhase(Date.now(), next, finished.at(-1)),
  };
}

export async function getStandings(season: number): Promise<Standings> {
  "use cache";
  cacheLife("minutes");
  const latest = must(await supabase.from("standings_snapshots").select("snapshot_date,matchday")
    .eq("competition_code", "SA").eq("season", season)
    .order("snapshot_date", { ascending: false }).limit(1), "순위표 날짜") as { snapshot_date: string; matchday: number | null }[];
  if (latest.length === 0) return { snapshotDate: null, matchday: null, table: [], milan: null, positionChange: null };

  const { snapshot_date, matchday } = latest[0];
  const table = must(await supabase.from("standings_snapshots")
    .select("team_fd_id,team_name,position,played,won,draw,lost,goals_for,goals_against,points")
    .eq("competition_code", "SA").eq("season", season).eq("snapshot_date", snapshot_date)
    .order("position"), "순위표") as StandingRow[];
  const milan = table.find((r) => r.team_fd_id === MILAN_FD_ID) ?? null;

  // 지난 라운드 = 밀란이 지금보다 한 경기 이상 덜 치렀던 가장 최근 스냅샷.
  // football-data의 matchday는 다음 라운드가 열리면 경기 전에 미리 올라가서 기준으로 쓰지 않는다.
  let positionChange: number | null = null;
  if (milan) {
    const prev = must(await supabase.from("standings_snapshots").select("position")
      .eq("competition_code", "SA").eq("season", season).eq("team_fd_id", MILAN_FD_ID)
      .lt("played", milan.played).order("snapshot_date", { ascending: false }).limit(1), "이전 순위") as { position: number }[];
    if (prev.length) positionChange = prev[0].position - milan.position;
  }
  return { snapshotDate: snapshot_date, matchday, table, milan, positionChange };
}

type SquadRow = Omit<SquadPlayer, "statsByComp" | "total" | "xg" | "absence" | "market_value_eur" | "age" | "photo" | "salary_net_eur" | "salary_gross_eur"> & {
  salaries: { net_annual_eur: number | null; gross_annual_eur: number | null }[];
  player_images: PhotoRow;
  player_season_stats: (SeasonStats & { competition_code: string })[];
  player_season_xg: NonNullable<SquadPlayer["xg"]>[];
  absences: NonNullable<SquadPlayer["absence"]>[];
  market_values: { value_eur: number }[];
};

export async function getSquad(season: number): Promise<SquadPlayer[]> {
  "use cache";
  cacheLife("minutes");
  const rows = must(await supabase.from("players")
    .select(`id,name,name_ko,position,position_group,shirt_number,birth_date,nationality,contract_until,
      player_season_stats(competition_code,appearances,minutes,goals,assists,yellow_cards,second_yellow_cards,red_cards,subs_on),
      player_season_xg(xg,xa),
      absences(kind,reason,until_on),
      market_values(value_eur),
      salaries(net_annual_eur,gross_annual_eur),
      ${PHOTO_SELECT}`)
    .eq("in_squad", true)
    .eq("player_season_stats.season", season)
    .eq("player_season_xg.season", season).eq("player_season_xg.competition_code", "SA")
    .eq("absences.is_current", true)
    .eq("salaries.season", season)
    .order("valued_on", { referencedTable: "market_values", ascending: false })
    .limit(1, { referencedTable: "market_values" })
    .order("shirt_number", { ascending: true, nullsFirst: false }), "스쿼드") as unknown as SquadRow[];

  const now = new Date();
  return rows.map(({ player_season_stats, player_season_xg, absences, market_values, player_images, salaries, ...p }) => ({
    ...p,
    age: ageOn(p.birth_date, now),
    statsByComp: Object.fromEntries(player_season_stats.map(({ competition_code, ...s }) => [competition_code, s])),
    total: sumStats(player_season_stats),
    xg: player_season_xg[0] ?? null,
    // 부상과 징계가 겹치면 복귀가 더 늦은 쪽
    absence: absences.sort((a, b) => (b.until_on ?? "9999").localeCompare(a.until_on ?? "9999"))[0] ?? null,
    market_value_eur: market_values[0]?.value_eur ?? null,
    photo: toPhoto(player_images),
    salary_net_eur: salaries[0]?.net_annual_eur ?? null,
    salary_gross_eur: salaries[0]?.gross_annual_eur ?? null,
  }));
}

export async function getSquadIds(): Promise<number[]> {
  "use cache";
  cacheLife("hours");
  const rows = must(await supabase.from("players").select("id").eq("in_squad", true), "선수 번호") as { id: number }[];
  return rows.map((r) => r.id);
}

export type PlayerMatchRow = {
  match_id: number;
  /** Transfermarkt 값: played / in squad(벤치) / not in squad / injured / absent */
  participation: string | null;
  started: boolean | null;
  minutes: number | null;
  goals: number | null;
  assists: number | null;
  yellow_cards: number | null;
  red_cards: number | null;
  sub_on_minute: number | null;
  sub_off_minute: number | null;
  match: Pick<Match, "kickoff_at" | "competition_code" | "matchday" | "stage" | "is_home" | "opponent_name" | "milan_goals" | "opponent_goals" | "result"> & { season: number };
};

export type PlayerDetail = {
  id: number; name: string; name_ko: string | null; position: string | null;
  position_group: SquadPlayer["position_group"]; shirt_number: number | null; birth_date: string | null;
  nationality: string | null; height_cm: number | null; foot: string | null; joined_on: string | null;
  contract_until: string | null; in_squad: boolean;
  player_season_stats: (SeasonStats & { season: number; competition_code: string; subs_off: number })[];
  player_season_xg: { season: number; competition_code: string; xg: number | null; xa: number | null; npxg: number | null; shots: number | null; key_passes: number | null }[];
  market_values: { valued_on: string; value_eur: number; club_name: string | null }[];
  absences: Absence[];
  transfers: { transfer_date: string | null; season_label: string | null; from_club: string | null; to_club: string | null; fee_text: string | null; fee_eur: number | null }[];
  salaries: { season: number; gross_annual_eur: number | null; net_annual_eur: number | null; source_name: string; source_url: string | null; note: string | null }[];
  player_match_stats: PlayerMatchRow[];
  player_source_ids: { source: string; source_player_id: string }[];
  photo: Photo | null;
};

export async function getPlayer(id: number): Promise<PlayerDetail | null> {
  "use cache";
  cacheLife("minutes");
  const res = await supabase.from("players")
    .select(`id,name,name_ko,position,position_group,shirt_number,birth_date,nationality,height_cm,foot,joined_on,contract_until,in_squad,
      player_season_stats(season,competition_code,appearances,minutes,goals,assists,yellow_cards,second_yellow_cards,red_cards,subs_on,subs_off),
      player_season_xg(season,competition_code,xg,xa,npxg,shots,key_passes),
      market_values(valued_on,value_eur,club_name),
      absences(kind,reason,started_on,until_on,games_missed,is_current),
      transfers(transfer_date,season_label,from_club,to_club,fee_text,fee_eur),
      salaries(season,gross_annual_eur,net_annual_eur,source_name,source_url,note),
      player_match_stats(match_id,participation,started,minutes,goals,assists,yellow_cards,red_cards,sub_on_minute,sub_off_minute,
        match:matches(kickoff_at,season,competition_code,matchday,stage,is_home,opponent_name,milan_goals,opponent_goals,result)),
      player_source_ids(source,source_player_id),
      ${PHOTO_SELECT}`)
    .eq("id", id)
    .order("valued_on", { referencedTable: "market_values", ascending: true })
    .order("started_on", { referencedTable: "absences", ascending: false })
    .order("transfer_date", { referencedTable: "transfers", ascending: false })
    .order("season", { referencedTable: "salaries", ascending: false })
    .maybeSingle();
  // 경기 연결(match)은 기록 1줄에 경기 1개라 객체로 온다 (타입 추론은 배열로 봄)
  const row = must(res, "선수") as unknown as (Omit<PlayerDetail, "photo"> & { player_images: PhotoRow }) | null;
  if (!row) return null;
  const { player_images, ...rest } = row;
  return { ...rest, photo: toPhoto(player_images) };
}

export async function getCurrentAbsences(): Promise<(Absence & { player: { id: number; name: string; name_ko: string | null; position_group: string | null } })[]> {
  "use cache";
  cacheLife("minutes");
  return must(await supabase.from("absences")
    .select("kind,reason,started_on,until_on,games_missed,is_current,source,source_url,player:players!inner(id,name,name_ko,position_group,in_squad)")
    .eq("is_current", true).eq("player.in_squad", true)
    .order("until_on", { ascending: true, nullsFirst: false }), "현재 결장") as never;
}

export async function getNews(limit = 30): Promise<NewsItem[]> {
  "use cache";
  cacheLife("minutes");
  // 같은 소식으로 묶인 기사 중 대표 기사만 (수집기가 신뢰도·티어·시간 순으로 대표를 정함)
  const rows = must(await supabase.from("news_articles")
    .select("id,title,url,published_at,summary_ko,credibility,topics,cited_reporter,importance,story_key,news_sources(name),news_article_players(players(id,name,name_ko))")
    .not("summary_ko", "is", null).eq("is_primary", true)
    .order("published_at", { ascending: false }).limit(limit), "뉴스") as unknown as (Omit<NewsItem, "source_name" | "players" | "related"> & {
      news_sources: { name: string } | null; news_article_players: { players: NewsItem["players"][number] | null }[];
    })[];

  const keys = [...new Set(rows.map((r) => r.story_key).filter((k): k is string => !!k))];
  const others = keys.length ? must(await supabase.from("news_articles")
    .select("story_key,url,news_sources(name)").in("story_key", keys).eq("is_primary", false).not("summary_ko", "is", null),
    "묶인 기사") as unknown as { story_key: string; url: string; news_sources: { name: string } | null }[] : [];

  return rows.map(({ news_sources, news_article_players, ...n }) => ({
    ...n,
    source_name: news_sources?.name ?? "",
    players: news_article_players.map((x) => x.players).filter((p): p is NewsItem["players"][number] => !!p),
    related: others.filter((o) => o.story_key === n.story_key).map((o) => ({ source_name: o.news_sources?.name ?? "", url: o.url })),
  }));
}

export type Credit = { kind: "선수 사진" | "배경"; subject: string; href: string | null; file_title: string; original_url: string;
  author: string | null; license: string; license_url: string | null };

/** /credits: 사이트에 쓰인 사진의 작가·라이선스·원본 */
export async function getCredits(): Promise<Credit[]> {
  "use cache";
  cacheLife("hours");
  const [photos, backgrounds] = await Promise.all([
    supabase.from("player_images").select("player_id,file_title,original_url,author,license,license_url,players(name,name_ko)").neq("storage_path", "").order("player_id"),
    supabase.from("backgrounds").select("slug,file_title,original_url,author,license,license_url").order("slug"),
  ]);
  const p = must(photos, "사진 출처") as unknown as { player_id: number; file_title: string; original_url: string; author: string | null;
    license: string; license_url: string | null; players: { name: string; name_ko: string | null } | null }[];
  const b = must(backgrounds, "배경 출처") as unknown as (Omit<Credit, "kind" | "subject" | "href"> & { slug: string })[];
  return [
    ...p.map(({ player_id, players, ...r }) => ({ kind: "선수 사진" as const, subject: players?.name_ko ?? players?.name ?? String(player_id), href: `/players/${player_id}`, ...r })),
    ...b.map(({ slug, ...r }) => ({ kind: "배경" as const, subject: slug, href: null, ...r })),
  ];
}

export type LineupPlayer = { player_id: number | null; name: string; name_ko?: string | null; shirt: number | null; x: number; y: number; captain: boolean };
export type Lineup = {
  match_id: number; kind: "actual" | "predicted"; formation: string | null; players: LineupPlayer[];
  source_name: string; source_url: string | null; updated_at: string;
  /** 예상 라인업의 매체 (Sky Sport, MilanNews.it …) */
  outlet?: string;
};

/**
 * 시즌 경기의 선발 라인업. 실제 선발(경기당 1개) + 예상 선발(매체마다 1개, 최신 순).
 * 한국어 이름이 있으면 붙인다
 */
export async function getLineups(season: number): Promise<Lineup[]> {
  "use cache";
  cacheLife("minutes");
  const [actual, predicted, names] = await Promise.all([
    supabase.from("match_lineups").select("match_id,kind,formation,players,source_name,source_url,updated_at,matches!inner(season)")
      .eq("matches.season", season).eq("kind", "actual"),
    supabase.from("predicted_lineups").select("match_id,outlet,formation,players,source_name,source_url,updated_at,matches!inner(season)")
      .eq("matches.season", season).order("updated_at", { ascending: false }),
    supabase.from("players").select("id,name_ko").not("name_ko", "is", null),
  ]);
  const ko = new Map((must(names, "선수 이름") as { id: number; name_ko: string }[]).map((p) => [p.id, p.name_ko]));
  const withKo = (ps: LineupPlayer[]) => ps.map((p) => ({ ...p, name_ko: p.player_id ? ko.get(p.player_id) ?? null : null }));
  return [
    ...(must(actual, "라인업") as unknown as Lineup[]).map((l) => ({
      match_id: l.match_id, kind: "actual" as const, formation: l.formation, source_name: l.source_name,
      source_url: l.source_url, updated_at: l.updated_at, players: withKo(l.players),
    })),
    ...(must(predicted, "예상 라인업") as unknown as (Lineup & { outlet: string })[]).map((l) => ({
      match_id: l.match_id, kind: "predicted" as const, formation: l.formation, source_name: l.source_name, outlet: l.outlet,
      source_url: l.source_url, updated_at: l.updated_at, players: withKo(l.players),
    })),
  ];
}

/** 팀 엠블럼 (세리에A, football-data 팀 ID 기준). 작은 아이콘으로만 쓴다 */
export type Team = { name: string; short_name: string | null; crest: string | null };

export async function getTeams(): Promise<Record<number, Team>> {
  "use cache";
  cacheLife("hours");
  const rows = must(await supabase.from("teams").select("fd_team_id,name,short_name,crest_storage_path"), "팀") as
    { fd_team_id: number; name: string; short_name: string | null; crest_storage_path: string | null }[];
  return Object.fromEntries(rows.map((t) => [t.fd_team_id, {
    name: t.name, short_name: t.short_name, crest: t.crest_storage_path ? publicImageUrl("team-crests", t.crest_storage_path) : null,
  }]));
}

/** 배경 사진 (config/background_images.json 으로 고른 것) */
export type Background = { url: string; author: string | null; license: string; license_url: string | null; original_url: string };

export async function getBackground(slug: string): Promise<Background | null> {
  "use cache";
  cacheLife("hours");
  const row = must(await supabase.from("backgrounds").select("storage_path,author,license,license_url,original_url").eq("slug", slug).maybeSingle(), "배경") as
    ({ storage_path: string } & Omit<Background, "url">) | null;
  if (!row) return null;
  const { storage_path, ...rest } = row;
  return { url: publicImageUrl("backgrounds", storage_path), ...rest };
}

/** 팀 기록: 늘 [밀란, 상대] */
export type TeamStats = Partial<Record<"possession" | "shots" | "shots_on" | "shots_off" | "saves" | "corners" | "free_kicks" | "fouls" | "offsides", [number, number]>>;

/** 경기 사건 (위키백과 경기 상자): 득점·경고·퇴장과 시간. side는 그 사건이 기록된 쪽 (자책골은 득을 본 팀) */
export type MatchEvent = {
  seq: number; minute: number; stoppage: number | null;
  kind: "goal" | "penalty_goal" | "own_goal" | "yellow" | "second_yellow" | "red";
  side: "milan" | "opponent"; player_name: string; player_id: number | null; source_url: string | null;
};

export type MatchPlayerRow = {
  player_id: number; participation: string | null; started: boolean | null; minutes: number | null;
  goals: number | null; assists: number | null; yellow_cards: number | null; red_cards: number | null;
  sub_on_minute: number | null; sub_off_minute: number | null; source: string;
  player: { name: string; name_ko: string | null; shirt_number: number | null; position_group: string | null } | null;
};

export type MatchDetail = {
  match: Match & { season: number };
  stats: TeamStats | null;
  statsSource: string | null;
  players: MatchPlayerRow[];
  events: MatchEvent[];
};

export async function getMatchIds(): Promise<number[]> {
  "use cache";
  cacheLife("hours");
  const rows = must(await supabase.from("matches").select("id").not("result", "is", null), "경기 번호") as { id: number }[];
  return rows.map((r) => r.id);
}

export async function getMatchDetail(id: number): Promise<MatchDetail | null> {
  "use cache";
  cacheLife("minutes");
  const [m, st, pl, ev] = await Promise.all([
    supabase.from("matches").select(`${MATCH_COLUMNS},season`).eq("id", id).maybeSingle(),
    supabase.from("match_team_stats").select("stats,source_url").eq("match_id", id).maybeSingle(),
    supabase.from("player_match_stats")
      .select("player_id,participation,started,minutes,goals,assists,yellow_cards,red_cards,sub_on_minute,sub_off_minute,source,player:players(name,name_ko,shirt_number,position_group)")
      .eq("match_id", id),
    supabase.from("match_events").select("seq,minute,stoppage,kind,side,player_name,player_id,source_url").eq("match_id", id).order("seq"),
  ]);
  const match = must(m, "경기") as unknown as MatchDetail["match"] | null;
  if (!match) return null;
  const stats = must(st, "팀 기록") as { stats: TeamStats; source_url: string | null } | null;
  return {
    match,
    stats: stats?.stats ?? null,
    statsSource: stats?.source_url ?? null,
    players: must(pl, "선수 기록") as unknown as MatchPlayerRow[],
    events: must(ev, "경기 사건") as MatchEvent[],
  };
}

/** 유럽대항전 리그 페이즈 순위 (위키백과). 가장 최근에 받은 날 기준 */
export type CupStandings = { snapshotDate: string | null; sourceUrl: string | null; table: Omit<StandingRow, "team_fd_id">[] };

export async function getCupStandings(season: number, code = "EL"): Promise<CupStandings> {
  "use cache";
  cacheLife("minutes");
  const latest = must(await supabase.from("cup_standings").select("snapshot_date,source_url")
    .eq("competition_code", code).eq("season", season).order("snapshot_date", { ascending: false }).limit(1), "대회 순위 날짜") as
    { snapshot_date: string; source_url: string | null }[];
  if (!latest[0]) return { snapshotDate: null, sourceUrl: null, table: [] };
  const rows = must(await supabase.from("cup_standings")
    .select("position,team_name,played,won,draw,lost,goals_for,goals_against,points")
    .eq("competition_code", code).eq("season", season).eq("snapshot_date", latest[0].snapshot_date)
    .order("position"), "대회 순위") as CupStandings["table"];
  return { snapshotDate: latest[0].snapshot_date, sourceUrl: latest[0].source_url, table: rows };
}

/** 다음 경기 상대 전적 (밀란 기준) */
export type H2H = {
  summary: { total: number; wins: number; draws: number; losses: number; goals_for: number; goals_against: number };
  matches: { date: string; competition: string | null; home: string; away: string; home_goals: number; away_goals: number }[];
};

export async function getH2H(): Promise<Record<number, H2H>> {
  "use cache";
  cacheLife("minutes");
  const rows = must(await supabase.from("match_h2h").select("match_id,summary,matches"), "상대 전적") as unknown as ({ match_id: number } & H2H)[];
  return Object.fromEntries(rows.map(({ match_id, ...h }) => [match_id, h]));
}

/** 리그 득점·도움 순위 (가장 최근 스냅샷) */
export type Scorer = { fd_player_id: number; player_name: string; team_fd_id: number | null; team_name: string | null;
  played: number | null; goals: number; assists: number | null; penalties: number | null };

export async function getScorers(season: number, code = "SA"): Promise<{ snapshotDate: string | null; rows: Scorer[] }> {
  "use cache";
  cacheLife("minutes");
  const latest = must(await supabase.from("league_scorers").select("snapshot_date").eq("competition_code", code).eq("season", season)
    .order("snapshot_date", { ascending: false }).limit(1), "득점 순위 날짜") as { snapshot_date: string }[];
  if (!latest[0]) return { snapshotDate: null, rows: [] };
  const rows = must(await supabase.from("league_scorers")
    .select("fd_player_id,player_name,team_fd_id,team_name,played,goals,assists,penalties")
    .eq("competition_code", code).eq("season", season).eq("snapshot_date", latest[0].snapshot_date), "득점 순위") as Scorer[];
  return { snapshotDate: latest[0].snapshot_date, rows };
}

/** 리그 전체 결과 → 팀별 라운드 누적 승점·득점·실점 */
export type PaceRow = { matchday: number; points: number; gf: number; ga: number };

export async function getLeaguePace(season: number, code = "SA"): Promise<Record<number, PaceRow[]>> {
  "use cache";
  cacheLife("minutes");
  const rows = must(await supabase.from("league_results").select("matchday,home_fd_id,away_fd_id,home_goals,away_goals,status")
    .eq("competition_code", code).eq("season", season).eq("status", "FINISHED").order("matchday"), "리그 결과") as
    { matchday: number; home_fd_id: number; away_fd_id: number; home_goals: number; away_goals: number }[];
  const byTeam: Record<number, { matchday: number; pts: number; gf: number; ga: number }[]> = {};
  for (const m of rows) {
    for (const [team, gf, ga] of [[m.home_fd_id, m.home_goals, m.away_goals], [m.away_fd_id, m.away_goals, m.home_goals]] as const) {
      (byTeam[team] ??= []).push({ matchday: m.matchday, pts: gf > ga ? 3 : gf === ga ? 1 : 0, gf, ga });
    }
  }
  // 연기 경기 때문에 라운드 순서와 실제 순서가 다를 수 있어 라운드 번호 순으로 누적
  return Object.fromEntries(Object.entries(byTeam).map(([team, list]) => {
    let points = 0, gf = 0, ga = 0;
    return [Number(team), list.sort((a, b) => a.matchday - b.matchday).map((r) => {
      points += r.pts; gf += r.gf; ga += r.ga;
      return { matchday: r.matchday, points, gf, ga };
    })];
  }));
}

/** 오늘 날짜(KST, 1970-01-01부터 날 수). 화면에서 D-day 계산용 — 현재 시각은 캐시 함수 안에서만 읽는다 */
export async function getTodayKst(): Promise<number> {
  "use cache";
  cacheLife("minutes");
  return Math.floor((Date.now() + 9 * 3600_000) / 86_400_000);
}

/** Transfermarkt를 마지막으로 받은 날 (자동 수집이 막혀서, 출전시간·시장가치 등은 이 날짜 기준) */
export async function getTransfermarktDate(): Promise<string | null> {
  return (await getLastUpdated()).find((u) => u.source === "transfermarkt")?.finishedAt ?? null;
}

/** 다음 경기 배당 기반 예상 확률 (밀란 기준 승·무·패, 업체 마진 뺀 중앙값) */
export type Odds = { win: number; draw: number; loss: number; bookmakers: number; updated_at: string };

export async function getOdds(): Promise<Record<number, Odds>> {
  "use cache";
  cacheLife("minutes");
  const rows = must(await supabase.from("match_odds").select("match_id,win,draw,loss,bookmakers,updated_at"), "배당") as
    ({ match_id: number } & Odds)[];
  return Object.fromEntries(rows.map(({ match_id, ...o }) => [match_id, { ...o, win: Number(o.win), draw: Number(o.draw), loss: Number(o.loss) }]));
}

/** 환율 (ECB 기준, 1 EUR당). 연봉을 PL식 주급(파운드)·원화로 바꿀 때 */
export type Fx = { GBP: number | null; KRW: number | null; date: string | null };

export async function getFx(): Promise<Fx> {
  "use cache";
  cacheLife("hours");
  const rows = must(await supabase.from("fx_rates").select("currency,rate,rate_date"), "환율") as { currency: string; rate: number; rate_date: string }[];
  const r = (c: string) => { const x = rows.find((y) => y.currency === c); return x ? Number(x.rate) : null; };
  return { GBP: r("GBP"), KRW: r("KRW"), date: rows[0]?.rate_date ?? null };
}

/** 시즌 전체 경기 사건 (지표 계산용: 15분 단위 득실, 선제골, 출전 중 득실) */
export type SeasonEvent = Pick<MatchEvent, "minute" | "stoppage" | "kind" | "side" | "player_id"> & { match_id: number };

export async function getSeasonEvents(season: number): Promise<SeasonEvent[]> {
  "use cache";
  cacheLife("minutes");
  return must(await supabase.from("match_events").select("match_id,minute,stoppage,kind,side,player_id,matches!inner(season)")
    .eq("matches.season", season).order("match_id").order("seq"), "시즌 경기 사건") as unknown as SeasonEvent[];
}

/** 시즌 전체 선수별 경기 기록 (출전 시 팀 성적·온오프 득실·최근 출전시간) */
export type SeasonPlayerMatch = {
  player_id: number; match_id: number; participation: string | null; started: boolean | null;
  minutes: number | null; sub_on_minute: number | null; sub_off_minute: number | null;
};

export async function getSeasonPlayerMatches(season: number): Promise<SeasonPlayerMatch[]> {
  "use cache";
  cacheLife("minutes");
  return must(await supabase.from("player_match_stats")
    .select("player_id,match_id,participation,started,minutes,sub_on_minute,sub_off_minute,matches!inner(season)")
    .eq("matches.season", season), "시즌 선수 경기 기록") as unknown as SeasonPlayerMatch[];
}

/** 언론 평점 (기사에서 추출, 매체별 선수 경기 평점) */
export type MediaRating = { match_id: number; outlet: string; player_name: string; player_id: number | null; score: number; source_url: string | null };

export async function getMediaRatings(season: number): Promise<MediaRating[]> {
  "use cache";
  cacheLife("minutes");
  const rows = must(await supabase.from("media_ratings")
    .select("match_id,outlet,player_name,player_id,score,source_url,matches!inner(season)").eq("matches.season", season), "언론 평점") as unknown as MediaRating[];
  return rows.map((r) => ({ ...r, score: Number(r.score) }));
}

/** 기사 속 기록 (뛴 거리·xG 등, 기사에서 추출) */
export type ArticleStat = { match_id: number | null; scope: "team" | "player"; player_id: number | null; player_name: string | null; label: string; value: string; source_url: string | null };

export async function getMatchArticleStats(matchId: number): Promise<ArticleStat[]> {
  "use cache";
  cacheLife("minutes");
  return must(await supabase.from("article_stats").select("match_id,scope,player_id,player_name,label,value,source_url")
    .eq("match_id", matchId).order("id"), "기사 속 기록") as ArticleStat[];
}
