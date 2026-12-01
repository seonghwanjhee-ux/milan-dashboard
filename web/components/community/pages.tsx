"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { sb, useAuth } from "@/lib/auth";

type Rank = { nickname: string; points: number; exact: number; predictions: number };

/** /ranking: 로그인 상태로 한 승부 예측 점수 (정확한 스코어 3점, 승무패 1점) */
export function RankingTable() {
  const [rows, setRows] = useState<Rank[] | null>(null);
  const { profile } = useAuth();
  useEffect(() => {
    sb().from("prediction_ranking").select("*").order("points", { ascending: false }).order("exact", { ascending: false }).limit(100)
      .then(({ data }) => setRows((data as Rank[]) ?? []));
  }, []);
  if (!rows) return <p className="py-10 text-center text-muted">불러오는 중…</p>;
  if (!rows.length) return <p className="rounded-lg border border-line bg-surface p-6 text-sm text-muted">아직 순위가 없어요. 로그인한 상태로 홈의 &lsquo;팬 승부 예측&rsquo;에 참여하면 경기가 끝난 뒤 점수가 쌓여요.</p>;
  // 같은 점수는 같은 순위 (점수 내림차순으로 받았으므로 처음 나온 자리 + 1)
  const ranks = rows.map((r) => rows.findIndex((x) => x.points === r.points) + 1);
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface p-5">
      <table className="w-full min-w-[360px] text-sm">
        <thead><tr className="border-b border-line text-left text-xs text-muted">
          <th className="py-2 font-medium">#</th><th className="py-2 font-medium">닉네임</th>
          <th className="py-2 text-right font-medium">점수</th><th className="py-2 text-right font-medium">스코어 적중</th><th className="py-2 text-right font-medium">예측</th>
        </tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const rank = ranks[i];
            return (
              <tr key={r.nickname} className={`border-b border-line last:border-0 ${profile?.nickname === r.nickname ? "bg-red-soft font-bold" : ""}`}>
                <td className="tabular py-2">{rank}</td><td className="py-2">{r.nickname}</td>
                <td className="tabular py-2 text-right font-bold">{r.points}</td><td className="tabular py-2 text-right">{r.exact}</td>
                <td className="tabular py-2 text-right text-muted">{r.predictions}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type Reported = {
  id: number; thread_id: number; thread_title: string; kind: string; target_key: string; body: string; status: string;
  report_count: number; author_nickname: string | null; author_id: string | null; created_at: string;
};

/** /admin: 신고·숨김 댓글 관리 (관리자만, DB 함수가 다시 확인) */
export function AdminPanel() {
  const { profile, loading } = useAuth();
  const [rows, setRows] = useState<Reported[]>([]);
  const [msg, setMsg] = useState("");
  const load = useCallback(() => {
    sb().rpc("admin_reports").then(({ data, error }) => { if (error) setMsg("불러오지 못했어요"); else setRows((data as Reported[]) ?? []); });
  }, []);
  useEffect(() => { if (profile?.role === "admin") load(); }, [profile, load]);
  if (loading) return <p className="py-10 text-center text-muted">불러오는 중…</p>;
  if (profile?.role !== "admin") return <p className="py-10 text-center text-muted">관리자만 볼 수 있어요.</p>;
  const setStatus = async (id: number, status: "visible" | "hidden_admin") => { await sb().rpc("admin_set_comment_status", { p_id: id, p_status: status }); load(); };
  const suspend = async (user: string, days: number) => { const { error } = await sb().rpc("admin_suspend", { p_user: user, p_days: days }); setMsg(error ? "실패" : days > 0 ? `${days}일 정지` : "정지 해제"); };
  return (
    <div className="flex flex-col gap-3">
      {msg && <p className="text-sm text-muted" role="status">{msg}</p>}
      {rows.length === 0 ? <p className="text-sm text-muted">신고된 댓글이 없어요.</p> : rows.map((r) => (
        <div key={r.id} className="rounded-lg border border-line bg-surface p-4 text-sm">
          <p className="flex flex-wrap justify-between gap-2 text-xs text-muted">
            <Link href={`/t/${r.kind}/${encodeURIComponent(r.target_key)}`} className="underline">{r.thread_title}</Link>
            <span>신고 {r.report_count} · {r.status === "visible" ? "보임" : r.status === "hidden_reports" ? "신고로 자동 숨김" : r.status === "hidden_admin" ? "관리자 숨김" : "삭제됨"} · {r.author_nickname ?? "탈퇴한 사용자"}</span>
          </p>
          <p className="mt-1.5 whitespace-pre-wrap break-words">{r.body}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {r.status !== "visible" && r.status !== "deleted" && <button type="button" onClick={() => setStatus(r.id, "visible")} className="min-h-9 rounded border border-line-2 px-3">다시 보이기</button>}
            {r.status === "visible" && <button type="button" onClick={() => setStatus(r.id, "hidden_admin")} className="min-h-9 rounded border border-red px-3 text-red-ink">숨기기</button>}
            {r.author_id && <>
              <button type="button" onClick={() => suspend(r.author_id!, 7)} className="min-h-9 rounded border border-line-2 px-3">작성자 7일 정지</button>
              <button type="button" onClick={() => suspend(r.author_id!, 0)} className="min-h-9 rounded border border-line-2 px-3 text-muted">정지 해제</button>
            </>}
          </div>
        </div>
      ))}
    </div>
  );
}
