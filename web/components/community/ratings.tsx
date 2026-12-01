"use client";

import Link from "next/link";
import { LoginLink } from "@/components/auth/login-link";
import { useCallback, useEffect, useState } from "react";
import { errorText, sb, useAuth } from "@/lib/auth";

type Row = { player_id: number; avg_score: number | null; votes: number; my_score: number | null };
export type RatingPlayer = { id: number; name: string; shirt: number | null };

/** 팬 평점: 경기 후 72시간 동안 1~10점. 결과는 누구나 볼 수 있다 */
export function FanRatings({ matchId, players, open }: { matchId: number; players: RatingPlayer[]; open: boolean }) {
  const { profile, session } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState("");
  const load = useCallback(() => {
    sb().rpc("match_ratings", { p_match: matchId }).then(({ data }) => setRows((data as Row[]) ?? []));
  }, [matchId]);
  useEffect(() => { load(); }, [load, session?.user.id]);

  // 평점 대상: DB가 정한 '그 경기에 뛴 선수'와 화면 선수 목록의 교집합
  const eligible = new Set(rows.map((r) => r.player_id));
  const list = players.filter((p) => eligible.has(p.id));
  const rate = async (playerId: number, score: number) => {
    setMsg("");
    const { error } = await sb().rpc("rate_player", { p_match: matchId, p_player: playerId, p_score: score });
    if (error) { setMsg(errorText(error.message)); return; }
    load();
  };
  if (list.length === 0) return <p className="text-sm text-muted">평점을 줄 선수 목록이 아직 없어요.</p>;
  return (
    <div className="flex flex-col gap-3">
      {!open ? <p className="text-xs text-muted">평점은 경기 후 72시간까지 받았어요. 결과만 볼 수 있어요.</p>
        : !session ? <p className="text-sm"><LoginLink className="font-semibold text-red-ink underline">로그인</LoginLink>하고 선수에게 평점을 주세요.</p>
        : !profile ? <p className="text-sm"><Link href="/welcome" className="font-semibold text-red-ink underline">가입을 마치면</Link> 평점을 줄 수 있어요.</p>
        : <p className="text-xs text-muted">숫자를 눌러 1~10점. 72시간 안에는 바꿀 수 있어요.</p>}
      {msg && <p className="text-sm text-red-ink" role="status">{msg}</p>}
      <ul className="flex flex-col divide-y divide-line">
        {list.map((p) => {
          const r = rows.find((x) => x.player_id === p.id)!;
          return (
            <li key={p.id} className="flex flex-col gap-1.5 py-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-baseline gap-2 text-sm">
                <span className="tabular w-6 text-xs text-muted">{p.shirt ?? "-"}</span>
                <Link href={`/players/${p.id}`} className="font-medium hover:text-red-ink">{p.name}</Link>
                <span className="tabular text-xs text-muted">{r.votes ? `평균 ${Number(r.avg_score).toFixed(1)} · ${r.votes}명` : "평점 없음"}</span>
              </span>
              {open && profile && (
                <span className="flex flex-wrap gap-1" role="group" aria-label={`${p.name} 평점`}>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((s) => (
                    <button key={s} type="button" onClick={() => rate(p.id, s)} aria-pressed={r.my_score === s}
                      className={`tabular h-8 w-8 rounded text-xs font-bold ${r.my_score === s ? "bg-red text-white" : "bg-surface-2 text-muted hover:text-ink"}`}>{s}</button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 선수 페이지: 경기별 팬 평점 */
export function PlayerFanRatings({ playerId }: { playerId: number }) {
  const [rows, setRows] = useState<{ match_id: number; opponent_name: string; avg_score: number; votes: number }[]>([]);
  useEffect(() => {
    sb().rpc("player_rating_history", { p_player: playerId }).then(({ data }) => setRows((data as typeof rows) ?? []));
  }, [playerId]);
  if (!rows.length) return <p className="text-sm text-muted">아직 팬 평점이 없어요. 경기 후 경기 상세에서 줄 수 있어요.</p>;
  const total = rows.reduce((s, r) => s + r.votes, 0);
  const avg = rows.reduce((s, r) => s + Number(r.avg_score) * r.votes, 0) / Math.max(1, total);
  return (
    <div>
      {rows.length >= 3 && <p className="mb-2 text-sm">시즌 팬 평점 <b className="font-display text-2xl">{avg.toFixed(1)}</b> <span className="text-xs text-muted">({rows.length}경기 · {total}표)</span></p>}
      <ul className="flex flex-wrap gap-2">
        {rows.map((r) => (
          <li key={r.match_id}><Link href={`/matches/${r.match_id}`} className="inline-flex items-center gap-1.5 rounded-md bg-surface-2 px-2.5 py-1 text-xs hover:text-ink">
            {r.opponent_name} <b className="tabular text-sm">{Number(r.avg_score).toFixed(1)}</b><span className="text-muted">{r.votes}명</span>
          </Link></li>
        ))}
      </ul>
    </div>
  );
}
