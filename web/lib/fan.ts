"use client";

import { sb } from "./auth";
import { useCallback, useEffect, useState } from "react";
import { deviceId, usePref } from "./prefs";

/**
 * 익명 팬 참여 (반응·투표). 브라우저에서 공개 키로 DB 함수 두 개만 부른다:
 *   cast_vote(종류, 대상, 기기 ID, 선택) / fan_results(종류, 대상)
 * 표 자체는 읽거나 쓸 수 없다. 기기 ID는 DB에서 해시로만 저장된다.
 */
// 로그인 세션이 있으면 함께 보낸다 → 승부 예측이 랭킹에 들어간다 (익명도 그대로 가능)

export type VoteKind = "reaction" | "motm" | "score" | "lineup";

const ERRORS: Record<string, string> = {
  "voting closed": "투표가 마감됐어요",
  "too many votes, try later": "잠시 뒤에 다시 해 주세요",
  "player did not play": "이 경기에 뛴 선수만 고를 수 있어요",
};

/** 결과 불러오기 + 투표. mine = 이 브라우저에서 고른 것 (화면 표시용) */
export function useFanVote<R, C>(kind: VoteKind, target: number) {
  const [results, setResults] = useState<R | null>(null);
  const [error, setError] = useState<string>("");
  const [mine, setMine] = usePref<C | null>(`vote:${kind}:${target}`, null);

  useEffect(() => {
    let alive = true;
    sb().rpc("fan_results", { p_kind: kind, p_target: target }).then(({ data }) => { if (alive && data) setResults(data as R); });
    return () => { alive = false; };
  }, [kind, target]);

  const vote = useCallback(async (choice: C, undo = false) => {
    setError("");
    const { data, error: e } = await sb().rpc("cast_vote", { p_kind: kind, p_target: target, p_device: deviceId(), p_choice: choice });
    if (e) { setError(ERRORS[e.message] ?? "저장하지 못했어요. 잠시 뒤 다시 해 주세요"); return false; }
    setResults(data as R);
    setMine(undo ? null : choice);
    return true;
  }, [kind, target, setMine]);

  return { results, mine, vote, error };
}

/** 뉴스 목록의 반응 수를 한 번에 */
export async function reactionCounts(ids: number[]): Promise<Record<string, Record<string, number>>> {
  if (ids.length === 0) return {};
  const { data } = await sb().rpc("fan_reaction_counts", { p_ids: ids.slice(0, 100) });
  return (data ?? {}) as Record<string, Record<string, number>>;
}

export async function react(articleId: number, emoji: string): Promise<Record<string, number> | null> {
  const { data, error } = await sb().rpc("cast_vote", { p_kind: "reaction", p_target: articleId, p_device: deviceId(), p_choice: { emoji } });
  return error ? null : (data as Record<string, number>);
}

/** 승부 예측 참가 코드: DB 투표자 값(sha256("milanhub:" + 기기 ID))의 앞 6자리.
 *  펨코 이벤트처럼 사이트 밖에서 "이 예측이 내 것"임을 밝힐 때 쓴다. 코드로는 투표할 수 없다.
 *  확인: select choice, created_at from fan_votes where kind = 'score' and target_id = <경기> and voter like lower('<코드>') || '%' */
export async function entryCode(): Promise<string> {
  const bytes = new TextEncoder().encode(`milanhub:${deviceId()}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...hash.slice(0, 3)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
