import Link from "next/link";
import type { ArticleStat, MediaRating } from "@/lib/data";

/** 매체 약칭 (표 머리) */
const SHORT: Record<string, string> = {
  "Gazzetta dello Sport": "가제타", "Corriere dello Sport": "CdS", "Tuttosport": "투토", "Corriere della Sera": "코세라",
  "MilanNews.it": "MN", "SempreMilan": "SM", "Calciomercato.com": "CM", "Football Italia": "FI",
};
export const outletShort = (o: string) => SHORT[o] ?? o.slice(0, 6);

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const tone = (v: number) => (v >= 7 ? "text-good font-bold" : v < 6 ? "text-red-ink" : "");

/**
 * 경기 언론 평점표: 선수 × 매체, 평균순. 평점은 기사에서 AI가 뽑은 값이라 매체 머리에 출처 링크.
 * names: player_id → 화면 이름 (없으면 기사 표기)
 */
export function MediaRatingsTable({ ratings, names }: { ratings: MediaRating[]; names: Record<number, string> }) {
  const outlets = [...new Set(ratings.map((r) => r.outlet))].sort((a, b) => ratings.filter((r) => r.outlet === b).length - ratings.filter((r) => r.outlet === a).length);
  const key = (r: MediaRating) => (r.player_id ? `p${r.player_id}` : r.player_name.toLowerCase());
  const players = [...new Map(ratings.map((r) => [key(r), r])).values()].map((r) => {
    const mine = ratings.filter((x) => key(x) === key(r));
    return { r, scores: Object.fromEntries(mine.map((x) => [x.outlet, x.score])) as Record<string, number>, mean: avg(mine.map((x) => x.score)) };
  }).sort((a, b) => b.mean - a.mean);
  const src = (o: string) => ratings.find((r) => r.outlet === o && r.source_url)?.source_url;
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="tabular w-full min-w-[360px] text-sm">
        <thead><tr className="border-b border-line text-right text-xs text-muted">
          <th className="sticky left-0 z-10 bg-surface py-2 text-left font-medium">선수</th>
          <th className="py-2 font-semibold text-ink">평균</th>
          {outlets.map((o) => (
            <th key={o} className="py-2 pl-2 font-medium" title={o}>
              {src(o) ? <a href={src(o)!} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">{outletShort(o)}</a> : outletShort(o)}
            </th>
          ))}
        </tr></thead>
        <tbody>
          {players.map(({ r, scores, mean }) => (
            <tr key={key(r)} className="border-b border-line last:border-0 text-right">
              <td className="sticky left-0 z-10 bg-surface py-1.5 text-left">
                {r.player_id ? <Link href={`/players/${r.player_id}`} className="hover:text-red-ink">{names[r.player_id] ?? r.player_name}</Link> : r.player_name}
              </td>
              <td className={`py-1.5 ${tone(mean)}`}>{mean.toFixed(1)}</td>
              {outlets.map((o) => <td key={o} className={`py-1.5 pl-2 ${scores[o] != null ? tone(scores[o]) : "text-faint"}`}>{scores[o] ?? "—"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 기사 속 기록: 결과표에 없는 수치 (xG·뛴 거리 등), 출처 기사 링크 */
export function ArticleStatsList({ stats, names }: { stats: ArticleStat[]; names: Record<number, string> }) {
  const seen = new Set<string>();
  const rows = stats.filter((s) => { const k = `${s.scope}|${s.player_id ?? s.player_name}|${s.label}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <ul className="grid gap-x-6 sm:grid-cols-2">
      {rows.map((s, i) => (
        <li key={i} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-sm">
          <span className="min-w-0 truncate text-muted">
            {s.scope === "player" && <b className="mr-1 font-semibold text-ink">{s.player_id ? names[s.player_id] ?? s.player_name : s.player_name}</b>}
            {s.label}
          </span>
          <span className="shrink-0">
            <b className="tabular">{s.value}</b>
            {s.source_url && <a href={s.source_url} target="_blank" rel="noreferrer" className="ml-1.5 text-xs text-faint hover:text-ink" aria-label="출처 기사">↗</a>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 선수 페이지: 경기별 언론 평점 평균 (매체 수) + 시즌 평균 */
export function PlayerMediaRatings({ ratings, matches }: { ratings: MediaRating[]; matches: { id: number; opponent_name: string; kickoff_at: string }[] }) {
  const byMatch = matches.filter((m) => ratings.some((r) => r.match_id === m.id))
    .sort((a, b) => a.kickoff_at.localeCompare(b.kickoff_at))
    .map((m) => { const rs = ratings.filter((r) => r.match_id === m.id); return { m, mean: avg(rs.map((r) => r.score)), n: rs.length }; });
  if (!byMatch.length) return <p className="text-sm text-muted">언론 평점 없음</p>;
  const season = avg(byMatch.map((x) => x.mean));
  return (
    <div>
      {byMatch.length >= 3 && <p className="mb-2 text-sm">시즌 평균 <b className={`font-display text-2xl ${tone(season)}`}>{season.toFixed(2)}</b> <span className="text-xs text-muted">({byMatch.length}경기)</span></p>}
      <ul className="flex flex-wrap gap-2">
        {byMatch.map(({ m, mean, n }) => (
          <li key={m.id}><Link href={`/matches/${m.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-surface-2 px-2.5 text-xs hover:text-ink">
            {m.opponent_name} <b className={`tabular text-sm ${tone(mean)}`}>{mean.toFixed(1)}</b><span className="text-muted">{n}곳</span>
          </Link></li>
        ))}
      </ul>
    </div>
  );
}

/** 통계 페이지: 시즌 평균 언론 평점 순위 (3경기 이상 평가받은 선수) */
export function MediaRatingRank({ ratings, matchIds, names }: { ratings: MediaRating[]; matchIds: Set<number>; names: Record<number, string> }) {
  const per = new Map<number, Map<number, number[]>>();
  for (const r of ratings) {
    if (!r.player_id || !matchIds.has(r.match_id)) continue;
    const m = per.get(r.player_id) ?? per.set(r.player_id, new Map()).get(r.player_id)!;
    m.set(r.match_id, [...(m.get(r.match_id) ?? []), r.score]);
  }
  const rows = [...per.entries()].map(([pid, ms]) => ({ pid, games: ms.size, mean: avg([...ms.values()].map(avg)) }))
    .filter((x) => x.games >= 3).sort((a, b) => b.mean - a.mean).slice(0, 10);
  if (!rows.length) return <p className="text-sm text-muted">3경기 이상 평가받은 선수가 아직 없어요</p>;
  return (
    <ol>
      {rows.map((x, i) => (
        <li key={x.pid} className="flex items-center gap-2.5 border-b border-line py-1.5 text-sm last:border-0">
          <span className="tabular w-5 text-right text-xs text-muted">{i + 1}</span>
          <Link href={`/players/${x.pid}`} className="min-w-0 flex-1 truncate hover:text-red-ink">{names[x.pid] ?? x.pid}</Link>
          <span className="text-xs text-muted">{x.games}경기</span>
          <span className={`tabular w-10 text-right font-display text-lg ${tone(x.mean)}`}>{x.mean.toFixed(2)}</span>
        </li>
      ))}
    </ol>
  );
}
