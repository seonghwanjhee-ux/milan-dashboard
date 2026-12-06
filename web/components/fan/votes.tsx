"use client";

import { useEffect, useState } from "react";
import { entryCode, react, reactionCounts, useFanVote } from "@/lib/fan";
import { usePref } from "@/lib/prefs";
import { sb, useAuth } from "@/lib/auth";
import { LoginLink } from "@/components/auth/login-link";

export const EMOJIS = ["🔥", "👍", "😮", "😢", "😡"] as const;
const NO_MINE: Record<string, string> = {};

/** 뉴스 목록 전체의 반응 수를 한 번에 불러와 각 기사 줄에 나눠 준다 */
export function useReactions(ids: number[]) {
  const [counts, setCounts] = useState<Record<string, Record<string, number>>>({});
  const [mine, setMine] = usePref<Record<string, string>>("reactions", NO_MINE);
  const key = ids.join(",");
  useEffect(() => {
    let alive = true;
    reactionCounts(key ? key.split(",").map(Number) : []).then((c) => alive && setCounts(c));
    return () => { alive = false; };
  }, [key]);

  async function toggle(id: number, emoji: string) {
    const res = await react(id, emoji);
    if (!res) return;
    setCounts((c) => ({ ...c, [id]: res }));
    const next = { ...mine };
    if (mine[id] === emoji) delete next[id]; else next[id] = emoji;
    setMine(next);
  }
  return { counts, mine, toggle };
}

/** 기사 한 줄의 이모지 버튼 (기기당 1개, 같은 걸 다시 누르면 취소) */
export function ReactionBar({ id, counts, mine, onToggle }: {
  id: number; counts?: Record<string, number>; mine?: string; onToggle: (id: number, e: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="반응">
      {EMOJIS.map((e) => {
        const n = counts?.[e] ?? 0;
        const on = mine === e;
        return (
          <button key={e} type="button" onClick={() => onToggle(id, e)} aria-pressed={on}
            className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] max-sm:min-h-10 max-sm:min-w-10 max-sm:justify-center ${on ? "border-stamp-red bg-[#fde8e8]" : "border-paper-line hover:border-paper-muted"}`}>
            <span aria-hidden>{e}</span>{n > 0 && <span className="tabular text-paper-ink-2">{n}</span>}
            <span className="sr-only">{e}{n > 0 ? ` ${n}개` : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

type ScoreResults = { total: number; win: number; draw: number; loss: number; top: { milan: number; opp: number; votes: number }[] };

/** 다음 경기 승부 예측 (로그인해야 가능, 계정당 하나, 킥오프 전까지 바꾸기 가능) */
export function ScorePrediction({ matchId, opponent }: { matchId: number; opponent: string }) {
  const { results, vote, error } = useFanVote<ScoreResults, { milan: number; opp: number }>("score", matchId);
  const { profile, loading } = useAuth();
  // 내 예측은 기기가 아니라 계정에 붙는다 → 서버에서 읽는다
  const [saved, setSaved] = useState<{ owner: string; pick: { milan: number; opp: number } } | null>(null);
  const mine = profile && saved?.owner === profile.id ? saved.pick : null;
  const [m, setM] = useState(2);
  const [o, setO] = useState(1);
  useEffect(() => {
    if (!profile) return;
    let alive = true;
    sb().rpc("my_predictions").then(({ data }) => {
      const r = (data as { match_id: number; milan: number; opp: number }[] | null)?.find((x) => x.match_id === matchId);
      if (!alive || !r) return;
      setSaved({ owner: profile.id, pick: { milan: r.milan, opp: r.opp } }); setM(r.milan); setO(r.opp);
    });
    return () => { alive = false; };
  }, [profile, matchId]);
  const submit = async () => { if (profile && await vote({ milan: m, opp: o })) setSaved({ owner: profile.id, pick: { milan: m, opp: o } }); };
  const t = results?.total ?? 0;
  const pct = (n: number) => (t ? Math.round((n / t) * 100) : 0);
  const num = (v: number, set: (n: number) => void, label: string) => (
    <input type="number" min={0} max={15} value={v} aria-label={label} onChange={(e) => set(Math.max(0, Math.min(15, Number(e.target.value) || 0)))}
      className="tabular w-14 rounded border border-line-2 bg-surface-2 px-2 py-1 text-center font-display text-2xl" />
  );
  const btn = "ml-1 rounded bg-red px-3 py-1.5 text-sm font-semibold text-white hover:bg-red/90 max-sm:min-h-11";
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] text-muted">팬 승부 예측 {mine && <span className="text-good">· 내 예측 {mine.milan}:{mine.opp}</span>}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">밀란</span>{num(m, setM, "밀란 득점")}<span className="font-display text-xl">:</span>{num(o, setO, `${opponent} 득점`)}<span className="text-sm">{opponent}</span>
        {loading ? null : profile
          ? <button type="button" onClick={submit} className={btn}>{mine ? "바꾸기" : "예측하기"}</button>
          : <LoginLink className={btn}>로그인하고 예측하기</LoginLink>}
      </div>
      {error && <p role="alert" className="text-xs text-red-ink">{error}</p>}
      {mine && profile && <EntryCode userId={profile.id} />}
      {t > 0 && (
        <div>
          <div className="flex h-2 gap-[2px]" role="img" aria-label={`승 ${pct(results!.win)}% 무 ${pct(results!.draw)}% 패 ${pct(results!.loss)}%`}>
            <div className="rounded-l-sm bg-red" style={{ width: `${pct(results!.win)}%` }} />
            <div className="bg-[#5a5a5a]" style={{ width: `${pct(results!.draw)}%` }} />
            <div className="rounded-r-sm bg-[#e8e8e8]" style={{ width: `${pct(results!.loss)}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {t}명 · 승 {pct(results!.win)}% 무 {pct(results!.draw)}% 패 {pct(results!.loss)}%
            {results!.top[0] && ` · 가장 많은 예측 ${results!.top[0].milan}:${results!.top[0].opp}`}
          </p>
        </div>
      )}
    </div>
  );
}

/** 내 예측 코드 (커뮤니티 이벤트에서 내 예측임을 밝힐 때) */
function EntryCode({ userId }: { userId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { entryCode(userId).then(setCode).catch(() => setCode(null)); }, [userId]);
  if (!code) return null;
  const copy = () => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
      내 예측 코드 <span className="tabular rounded bg-surface-2 px-1.5 py-0.5 font-mono text-sm font-semibold tracking-wider text-ink">{code}</span>
      <button type="button" onClick={copy} className="rounded border border-line-2 px-2 py-0.5 hover:text-ink max-sm:min-h-9">{copied ? "복사됨" : "복사"}</button>
    </p>
  );
}

type MotmResults = { total: number; top: { player_id: number; votes: number }[] };

/** 경기 MOTM 투표 (경기 후 10일까지, 뛴 선수만) */
export function MotmVote({ matchId, players }: { matchId: number; players: { id: number; name: string; shirt: number | null }[] }) {
  const { results, mine, vote, error } = useFanVote<MotmResults, { player_id: number }>("motm", matchId);
  const total = results?.total ?? 0;
  const votesOf = (id: number) => results?.top.find((t) => t.player_id === id)?.votes ?? 0;
  const ranked = [...players].sort((a, b) => votesOf(b.id) - votesOf(a.id));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{total}명 참여 {mine && <span className="text-good">· 내 예측 포함</span>}</p>
      {error && <p role="alert" className="text-xs text-red-ink">{error}</p>}
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {ranked.map((p) => {
          const v = votesOf(p.id);
          const on = mine?.player_id === p.id;
          return (
            <li key={p.id}>
              <button type="button" onClick={() => vote({ player_id: p.id })} aria-pressed={on}
                className={`relative flex w-full items-center gap-2 overflow-hidden rounded border px-3 py-1.5 text-left text-sm max-sm:min-h-11 ${on ? "border-red" : "border-line-2 hover:border-ink"}`}>
                <span aria-hidden className="absolute inset-y-0 left-0 bg-red-soft" style={{ width: `${total ? (v / total) * 100 : 0}%` }} />
                <span className="tabular relative text-xs text-muted">{p.shirt ?? "-"}</span>
                <span className="relative flex-1 truncate">{p.name}</span>
                {total > 0 && <span className="tabular relative text-xs">{Math.round((v / total) * 100)}%</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
