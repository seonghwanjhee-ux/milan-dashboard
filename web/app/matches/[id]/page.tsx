import { cacheLife } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getLineups, getMatchArticleStats, getMatchDetail, getMatchIds, getMediaRatings, getSquad, getTeams, MILAN_FD_ID,
  type ArticleStat, type MediaRating,
  type Lineup, type MatchDetail, type MatchEvent, type MatchPlayerRow, type Team, type TeamStats,
} from "@/lib/data";
import { eventMinutes, SubImpact, Timeline } from "@/components/match/report";
import { MatchTalk } from "@/components/community/match-talk";
import { ArticleStatsList, MediaRatingsTable } from "@/components/match/media-ratings";
import { FanRatings } from "@/components/community/ratings";
import { kstDateTime } from "@/lib/format";
import { COMPETITION, roundLabel } from "@/lib/labels";
import { TeamCrest } from "@/components/brand";
import { shortFormation } from "@/components/home/formazione";
import { LineupSource, Pitch } from "@/components/lineup/pitch";
import { Card, Container, Empty, ResultBadge } from "@/components/ui";
import { MotmVote } from "@/components/fan/votes";

export async function generateStaticParams() {
  return (await getMatchIds()).map((id) => ({ id: String(id) }));
}

export default function MatchPage(props: PageProps<"/matches/[id]">) {
  return (
    <Suspense fallback={<p className="py-24 text-center font-label text-lg text-muted">불러오는 중…</p>}>
      <MatchContent params={props.params} />
    </Suspense>
  );
}

async function MatchContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const matchId = Number(id);
  if (!Number.isInteger(matchId)) notFound();
  const detail = await getMatchDetail(matchId);
  if (!detail) notFound();
  const [lineups, teams, ratings, stats, squad] = await Promise.all([
    getLineups(detail.match.season), getTeams(), getMediaRatings(detail.match.season), getMatchArticleStats(matchId), getSquad(detail.match.season),
  ]);
  const media = { ratings: ratings.filter((r) => r.match_id === matchId), stats,
    names: Object.fromEntries(squad.map((p) => [p.id, p.name_ko ?? p.name])) as Record<number, string> };
  const lineup = lineups.find((l) => l.match_id === matchId && l.kind === "actual")
    ?? lineups.find((l) => l.match_id === matchId && l.kind === "predicted") ?? null;
  return <MatchView detail={detail} lineup={lineup} teams={teams} media={media} />;
}

const STAT_ROWS: { key: keyof TeamStats; label: string; unit?: string }[] = [
  { key: "shots", label: "슈팅" },
  { key: "shots_on", label: "유효 슈팅" },
  { key: "possession", label: "점유율", unit: "%" },
  { key: "corners", label: "코너킥" },
  { key: "fouls", label: "파울" },
  { key: "offsides", label: "오프사이드" },
  { key: "saves", label: "선방" },
  { key: "shots_off", label: "빗나간 슈팅" },
  { key: "free_kicks", label: "프리킥" },
];

/** 유효 슈팅 = 골(자책골 제외) + 상대 골키퍼 선방. 소스에 유효 슈팅 칸이 없어서 계산한다 */
function withShotsOn(stats: TeamStats | null, m: { milan_goals: number | null; opponent_goals: number | null }, events: MatchEvent[]): TeamStats | null {
  if (!stats?.saves || m.milan_goals == null || m.opponent_goals == null) return stats;
  const og = (side: string) => events.filter((e) => e.kind === "own_goal" && e.side === side).length;
  return { ...stats, shots_on: [m.milan_goals - og("milan") + stats.saves[1], m.opponent_goals - og("opponent") + stats.saves[0]] };
}

async function MatchView({ detail, lineup, teams, media }: {
  detail: MatchDetail; lineup: Lineup | null; teams: Record<number, Team>;
  media: { ratings: MediaRating[]; stats: ArticleStat[]; names: Record<number, string> };
}) {
  "use cache";
  cacheLife("minutes");
  const { match: m, players, events } = detail;
  const stats = withShotsOn(detail.stats, m, events);
  const milan = teams[MILAN_FD_ID];
  const opp = m.opponent_fd_id ? teams[m.opponent_fd_id] : null;
  const home = m.is_home ? { name: "밀란", team: milan, goals: m.milan_goals } : { name: m.opponent_name, team: opp, goals: m.opponent_goals };
  const away = m.is_home ? { name: m.opponent_name, team: opp, goals: m.opponent_goals } : { name: "밀란", team: milan, goals: m.milan_goals };
  const finished = m.result != null;

  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-8">
      <Link href="/matches" className="font-label text-[15px] font-semibold text-muted hover:text-ink">← 경기 데이터</Link>

      <section className="rounded-xl border border-line bg-surface p-6 sm:p-8">
        <p className="text-center font-label text-[17px] font-semibold text-red-ink">
          {COMPETITION[m.competition_code] ?? m.competition_name} {roundLabel(m)} · {m.is_home ? "홈" : "원정"}
        </p>
        <p className="tabular mt-1 text-center text-sm text-muted">{kstDateTime(m.kickoff_at, m.kickoff_time_tbd)}</p>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <TeamSide {...home} />
          <div className="flex flex-col items-center gap-2">
            <h1 className="font-display text-[clamp(44px,8vw,72px)] leading-none">
              {finished ? `${home.goals}:${away.goals}` : "VS"}
            </h1>
            {finished && <ResultBadge result={m.result} size="lg" />}
          </div>
          <TeamSide {...away} />
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
        <Card title="팀 기록" action={detail.statsSource ? <SourceLink url={detail.statsSource} /> : null}>
          {stats ? <StatBars stats={stats} opponent={m.opponent_name} /> : (
            <Empty title="이 경기 팀 기록은 아직 없어요">
              {finished ? "Transfermarkt 차단으로 없음 · 득점·카드는 아래 타임라인" : "경기 후 표시"}
            </Empty>
          )}
        </Card>
        <Card title={lineup ? `${lineup.kind === "predicted" ? "예상" : "선발"} 라인업 · ${shortFormation(lineup.formation)}` : "라인업"}>
          {lineup ? (
            <div className="flex flex-col gap-2">
              <Pitch lineup={lineup} />
              <div className="mx-auto max-w-[380px]"><LineupSource lineup={lineup} /></div>
            </div>
          ) : <Empty title="라인업이 아직 없어요" />}
        </Card>
      </div>

      {finished && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
          <Card title="득점 타임라인" action={events[0]?.source_url ? <a href={events[0].source_url} target="_blank" rel="noreferrer" className="text-xs text-muted hover:text-ink hover:underline">위키백과</a> : null}>
            <Timeline events={events} players={players} opponent={m.opponent_name} />
          </Card>
          <Card title="교체 효과" action={<span className="text-xs text-muted">투입 뒤 뛴 동안 팀 득실</span>}>
            <SubImpact events={events} players={players} />
          </Card>
        </div>
      )}

      {finished && players.some((r) => r.participation === "played") && (
        <div id="motm" className="scroll-mt-24">
        <Card title="팬 MOTM 투표" action={<span className="text-xs text-muted">경기 후 10일까지 · 로그인 없이 기기당 1표</span>}>
          <MotmVote matchId={m.id} players={players.filter((r) => r.participation === "played").map((r) => ({
            id: r.player_id, name: r.player?.name_ko ?? r.player?.name ?? String(r.player_id), shirt: r.player?.shirt_number ?? null,
          }))} />
        </Card>
        </div>
      )}

      {finished && (media.ratings.length > 0 || media.stats.length > 0) && (
        <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
          {media.ratings.length > 0 && (
            <Card title="언론 평점" action={<span className="text-xs text-muted">기사에서 자동 추출 · 매체명 누르면 원문</span>}>
              <MediaRatingsTable ratings={media.ratings} names={media.names} />
            </Card>
          )}
          {media.stats.length > 0 && (
            <Card title="기사 속 기록" action={<span className="text-xs text-muted">결과표에 없는 수치 · ↗ 원문</span>}>
              <ArticleStatsList stats={media.stats} names={media.names} />
            </Card>
          )}
        </div>
      )}

      {finished && (
        <Card title="팬 평점" action={<span className="text-xs text-muted">경기 후 72시간 · 로그인 · 1~10점</span>}>
          <FanRatings matchId={m.id} open={ratingOpen(m.kickoff_at)} players={ratingPlayers(players, lineup)} />
        </Card>
      )}

      <div id="talk" className="scroll-mt-24">
        <Card title="경기 스레드" action={<span className="text-xs text-muted">읽기는 누구나 · 쓰기는 로그인</span>}>
          <MatchTalk matchId={m.id} title={`${m.opponent_name}전`} />
        </Card>
      </div>

      <Card title="밀란 선수 기록" action={players[0] ? <span className="text-xs text-muted">{sourceName(players[0].source)}</span> : null}>
        {players.length ? <PlayerTable rows={players} events={events} /> : <Empty title="선수 기록이 아직 없어요" />}
      </Card>
    </Container>
  );
}

/** 평점 기간: 킥오프 + 74시간 (경기 끝나고 약 72시간). 캐시된 MatchView 안에서만 부른다. DB 함수가 다시 확인한다 */
function ratingOpen(kickoff: string): boolean {
  return new Date(kickoff).getTime() + 74 * 3600_000 > Date.now();
}

/** 평점 후보: 출전 기록 + 실제 선발 (어느 선수가 대상인지는 DB가 최종 결정) */
function ratingPlayers(rows: MatchPlayerRow[], lineup: Lineup | null) {
  const out = new Map<number, { id: number; name: string; shirt: number | null }>();
  for (const r of rows) if (r.participation === "played") out.set(r.player_id, { id: r.player_id, name: r.player?.name_ko ?? r.player?.name ?? String(r.player_id), shirt: r.player?.shirt_number ?? null });
  for (const p of lineup?.kind === "actual" ? lineup.players : []) if (p.player_id && !out.has(p.player_id)) out.set(p.player_id, { id: p.player_id, name: p.name_ko ?? p.name, shirt: p.shirt });
  return [...out.values()];
}

function sourceName(source: string): string {
  return source === "espn" ? "ESPN" : source === "transfermarkt" ? "Transfermarkt" : source;
}

function SourceLink({ url }: { url: string }) {
  const name = url.includes("espn.com") ? "ESPN" : url.includes("transfermarkt") ? "Transfermarkt" : "출처";
  return <a href={url} target="_blank" rel="noreferrer" className="text-xs text-muted hover:text-ink hover:underline">{name}</a>;
}

function TeamSide({ name, team }: { name: string; team: Team | null | undefined }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <TeamCrest team={team} name={name === "밀란" ? null : name} size={56} slot={{ w: 48, h: 58 }} />
      <span className="max-w-full truncate text-lg font-bold">{name}</span>
    </div>
  );
}

/** 밀란(빨강) vs 상대(밝은 회색) 나란히 막대. 값은 양 끝에 숫자로 늘 표시 */
function StatBars({ stats, opponent }: { stats: TeamStats; opponent: string }) {
  const rows = STAT_ROWS.filter((r) => stats[r.key]);
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex justify-between text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-red" />밀란</span>
        <span className="flex items-center gap-1.5">{opponent}<span className="h-3 w-3 rounded-sm bg-[#e8e8e8]" /></span>
      </div>
      {rows.map(({ key, label, unit = "" }) => {
        const [a, b] = stats[key]!;
        const total = a + b || 1;
        return (
          <div key={key} title={`${label}: 밀란 ${a}${unit} · ${opponent} ${b}${unit}`}>
            <div className="mb-1 grid grid-cols-[3rem_1fr_3rem] items-baseline text-sm">
              <span className={`tabular text-left font-bold ${a > b ? "text-ink" : "text-muted"}`}>{a}{unit}</span>
              <span className="text-center text-[13px] text-muted">{label}</span>
              <span className={`tabular text-right font-bold ${b > a ? "text-ink" : "text-muted"}`}>{b}{unit}</span>
            </div>
            <div className="flex h-2 gap-[2px]" aria-hidden>
              <div className="rounded-l-sm bg-red" style={{ width: `${(a / total) * 100}%` }} />
              <div className="rounded-r-sm bg-[#e8e8e8]" style={{ width: `${(b / total) * 100}%` }} />
            </div>
          </div>
        );
      })}
      <p className="text-xs text-muted">유효 슈팅 = 골 + 상대 선방 · 패스 성공률 데이터 없음</p>
    </div>
  );
}

const GROUP_ORDER: Record<string, number> = { GK: 0, DF: 1, MF: 2, FW: 3 };

function appearance(r: MatchPlayerRow): string {
  if (r.participation !== "played") {
    return { "in squad": "벤치", "not in squad": "명단 제외", injured: "부상", absent: "결장" }[r.participation ?? ""] ?? "—";
  }
  // Transfermarkt는 하프타임 교체를 46분으로 적는다
  if (r.started) {
    if (!r.sub_off_minute) return "선발 풀타임";
    return r.sub_off_minute === 46 && r.minutes === 45 ? "선발 · 하프타임 교체" : `선발 · ${r.sub_off_minute}′ 교체`;
  }
  if (!r.sub_on_minute) return "교체 출전";
  return r.sub_on_minute === 46 ? "후반 시작 투입" : `${r.sub_on_minute}′ 투입`;
}

function PlayerTable({ rows, events }: { rows: MatchPlayerRow[]; events: MatchEvent[] }) {
  const rank = (r: MatchPlayerRow) => (r.participation === "played" ? (r.started ? 0 : 1) : 2);
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b)
    || (GROUP_ORDER[a.player?.position_group ?? ""] ?? 9) - (GROUP_ORDER[b.player?.position_group ?? ""] ?? 9)
    || (a.player?.shirt_number ?? 99) - (b.player?.shirt_number ?? 99));
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[560px] text-sm">
        <thead><tr className="border-b border-line text-left text-xs text-muted">
          <th className="px-3 py-2 font-medium">선수</th><th className="px-3 py-2 font-medium">출전</th>
          <th className="px-3 py-2 text-right font-medium">분</th><th className="px-3 py-2 text-right font-medium">골</th>
          <th className="px-3 py-2 text-right font-medium">도움</th><th className="px-3 py-2 text-right font-medium">카드</th>
        </tr></thead>
        <tbody>
          {sorted.map((r) => {
            const played = r.participation === "played";
            return (
              <tr key={r.player_id} className={`border-b border-line last:border-0 ${played ? "" : "text-muted"}`}>
                <td className="px-3 py-2">
                  <Link href={`/players/${r.player_id}`} className="hover:text-red-ink">
                    <span className="tabular mr-1.5 text-xs text-muted">{r.player?.shirt_number ?? "-"}</span>
                    {r.player?.name_ko ?? r.player?.name ?? r.player_id}
                  </Link>
                </td>
                <td className="px-3 py-2 text-xs">{appearance(r)}</td>
                <td className="tabular px-3 py-2 text-right">{played ? r.minutes ?? "—" : ""}</td>
                <td className="tabular px-3 py-2 text-right font-bold">
                  {played && r.goals ? r.goals : ""}
                  {played && r.goals ? <span className="block text-[11px] font-normal text-muted">{eventMinutes(events, r.player_id, ["goal", "penalty_goal"])}</span> : null}
                </td>
                <td className="tabular px-3 py-2 text-right">{played && r.assists ? r.assists : ""}</td>
                <td className="px-3 py-2 text-right">
                  {r.yellow_cards ? <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-[#f2c200] align-middle" title="경고" /> : null}
                  {r.red_cards ? <span className="ml-0.5 inline-block h-3.5 w-2.5 rounded-[2px] bg-red align-middle" title="퇴장" /> : null}
                  {(r.yellow_cards || r.red_cards) ? <span className="block text-[11px] text-muted">{eventMinutes(events, r.player_id, ["yellow", "second_yellow", "red"])}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-3 pt-3 text-xs text-muted sm:px-0">작은 숫자: 골·카드 시간 (위키백과) · 선수별 슈팅 데이터 없음</p>
    </div>
  );
}
