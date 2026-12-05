"use client";

import Link from "next/link";
import { LoginLink } from "@/components/auth/login-link";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorText, sb, useAuth } from "@/lib/auth";

export type ThreadKind = "match_preview" | "match_live" | "match_review" | "player" | "match_stats" | "chart" | "news" | "lineup";
type Thread = { id: number; title: string; opens_at: string | null; closes_at: string | null; comment_count: number };
type Comment = {
  id: number; thread_id: number; parent_id: number | null; author_nickname: string | null; is_mine: boolean;
  body: string; status: "visible" | "deleted"; like_count: number; created_at: string; edited_at: string | null; liked: boolean;
};

const POLL_MS = 12_000;
const REASONS: [string, string][] = [["abuse", "욕설·비하"], ["hate", "혐오"], ["spam", "도배·광고"], ["privacy", "개인정보 노출"], ["other", "기타"]];

function ago(now: number, iso: string): string {
  const s = (now - new Date(iso).getTime()) / 1000;
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return new Date(iso).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" });
}

/**
 * 댓글 스레드. 읽기는 로그인 없이, 쓰기·공감·신고는 로그인.
 * live면 화면이 보이는 동안 12초마다 새 댓글만 받아 온다(Realtime 대신 — 무료 플랜 동시 연결 한도를 쓰지 않음).
 */
export function ThreadView({ kind, targetKey, title, live = false, compact = false }: {
  kind: ThreadKind; targetKey: string; title: string; live?: boolean; compact?: boolean;
}) {
  const { session, profile } = useAuth();
  const [thread, setThread] = useState<Thread | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lastId = useRef(0);
  // 화면의 '방금/몇 분 전'과 열림·닫힘 판단 기준 시각 (불러올 때마다 갱신)
  const [now, setNow] = useState(0);

  const load = useCallback(async (onlyNew: boolean) => {
    const { data: t } = await sb().from("threads").select("id,title,opens_at,closes_at,comment_count").eq("kind", kind).eq("target_key", targetKey).maybeSingle();
    setThread(t as Thread | null);
    setNow(Date.now());
    if (!t) { setLoaded(true); return; }
    let q = sb().from("comments_view").select("*").eq("thread_id", (t as Thread).id).order("id").limit(300);
    if (onlyNew && lastId.current) q = q.gt("id", lastId.current);
    const { data } = await q;
    const rows = (data as Comment[]) ?? [];
    if (rows.length) lastId.current = rows[rows.length - 1].id;
    setComments((prev) => (onlyNew ? [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))] : rows));
    setLoaded(true);
  }, [kind, targetKey]);

  useEffect(() => {
    lastId.current = 0;
    const t = setTimeout(() => load(false), 0);
    return () => clearTimeout(t);
  }, [load, session?.user.id]);

  // 라이브: 화면이 보일 때만 새 댓글 확인
  useEffect(() => {
    if (!live) return;
    const tick = () => { if (document.visibilityState === "visible") load(true); };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [live, load]);

  const notYet = thread?.opens_at && now < new Date(thread.opens_at).getTime();
  const closed = thread?.closes_at && now > new Date(thread.closes_at).getTime();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true); setError("");
    const { error: err } = await sb().rpc("post_comment", { p_kind: kind, p_key: targetKey, p_title: title, p_parent: replyTo?.id ?? null, p_body: body });
    setBusy(false);
    if (err) { setError(errorText(err.message)); return; }
    setBody(""); setReplyTo(null);
    await load(!!lastId.current);
  };
  const like = async (c: Comment) => {
    if (!profile) { setError("공감하려면 로그인해 주세요"); return; }
    const { data, error: err } = await sb().rpc("toggle_like", { p_id: c.id });
    if (err) { setError(errorText(err.message)); return; }
    setComments((cs) => cs.map((x) => (x.id === c.id ? { ...x, liked: !x.liked, like_count: data as number } : x)));
  };
  const report = async (c: Comment, reason: string) => {
    const { error: err } = await sb().rpc("report_comment", { p_id: c.id, p_reason: reason });
    setError(err ? errorText(err.message) : "신고했어요. 운영자가 확인할게요");
  };
  const remove = async (c: Comment) => {
    const { error: err } = await sb().rpc("delete_comment", { p_id: c.id });
    if (err) { setError(errorText(err.message)); return; }
    setComments((cs) => cs.map((x) => (x.id === c.id ? { ...x, status: "deleted", body: "" } : x)));
  };
  const edit = async (c: Comment, text: string) => {
    const { error: err } = await sb().rpc("edit_comment", { p_id: c.id, p_body: text });
    if (err) { setError(errorText(err.message)); return false; }
    setComments((cs) => cs.map((x) => (x.id === c.id ? { ...x, body: text.trim(), edited_at: new Date().toISOString() } : x)));
    return true;
  };

  const roots = comments.filter((c) => !c.parent_id);
  const replies = (id: number) => comments.filter((c) => c.parent_id === id);
  const canWrite = !notYet && !closed;

  return (
    <div className="flex flex-col gap-4">
      {!compact && (
        <p className="flex items-center justify-between text-sm text-muted">
          <span>댓글 {comments.filter((c) => c.status === "visible").length}개{live && <span className="ml-2 rounded bg-red px-1.5 py-0.5 text-[11px] font-bold text-white">LIVE · 12초마다 새로고침</span>}</span>
        </p>
      )}

      {/* 쓰기 */}
      {notYet ? <p className="rounded-md bg-surface-2 p-3 text-sm text-muted">{new Date(thread!.opens_at!).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}에 열려요.</p>
        : closed ? <p className="rounded-md bg-surface-2 p-3 text-sm text-muted">이 스레드는 닫혔어요. 읽기만 할 수 있어요.</p>
        : !session ? <p className="rounded-md bg-surface-2 p-3 text-sm"><LoginLink className="font-semibold text-red-ink underline">로그인</LoginLink>하고 이야기에 참여해 보세요.</p>
        : !profile ? <p className="rounded-md bg-surface-2 p-3 text-sm"><Link href="/welcome" className="font-semibold text-red-ink underline">가입을 마치면</Link> 댓글을 쓸 수 있어요.</p>
        : canWrite && (
          <form onSubmit={submit} className="flex flex-col gap-2">
            {replyTo && (
              <p className="flex items-center justify-between rounded bg-surface-2 px-3 py-1.5 text-xs text-muted">
                <span>{replyTo.author_nickname ?? "탈퇴한 사용자"}님에게 답글</span>
                <button type="button" onClick={() => setReplyTo(null)} className="underline">취소</button>
              </p>
            )}
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={compact ? 2 : 3} aria-label="댓글"
              placeholder={live ? "지금 경기 어때요?" : "댓글을 남겨 주세요 (1000자까지)"}
              className="w-full resize-y rounded-md border border-line-2 bg-surface-2 p-3 text-[15px]" />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-faint">{body.length}/1000 · {profile.nickname}</span>
              <button type="submit" disabled={busy || !body.trim()} className="min-h-10 rounded-md bg-red px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? "올리는 중…" : "등록"}</button>
            </div>
          </form>
        )}
      {error && <p className="text-sm text-red-ink" role="status">{error}</p>}

      {/* 목록 */}
      {!loaded ? <p className="text-sm text-muted">불러오는 중…</p>
        : roots.length === 0 ? <p className="text-sm text-muted">아직 댓글이 없어요. 첫 댓글을 남겨 보세요.</p>
        : (
          <ul className="flex flex-col divide-y divide-line">
            {roots.map((c) => (
              <li key={c.id} className="py-3">
                <CommentItem c={c} now={now} canAct={!!profile} onReply={() => setReplyTo(c)} onLike={like} onReport={report} onDelete={remove} onEdit={edit} />
                {replies(c.id).length > 0 && (
                  <ul className="mt-2 flex flex-col gap-2 border-l-2 border-line pl-3 sm:ml-2">
                    {replies(c.id).map((r) => (
                      <li key={r.id}><CommentItem c={r} now={now} canAct={!!profile} onReply={() => setReplyTo(c)} onLike={like} onReport={report} onDelete={remove} onEdit={edit} /></li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

function CommentItem({ c, now, canAct, onReply, onLike, onReport, onDelete, onEdit }: {
  c: Comment; now: number; canAct: boolean; onReply: () => void; onLike: (c: Comment) => void; onReport: (c: Comment, r: string) => void;
  onDelete: (c: Comment) => void; onEdit: (c: Comment, text: string) => Promise<boolean>;
}) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  if (c.status === "deleted") return <p className="text-sm text-faint">삭제된 댓글이에요</p>;
  const editable = c.is_mine && now - new Date(c.created_at).getTime() < 10 * 60_000;
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
        <span className={`font-semibold ${c.author_nickname ? "text-ink" : ""}`}>{c.author_nickname ?? "탈퇴한 사용자"}</span>
        <span>{ago(now, c.created_at)}{c.edited_at ? " · 수정됨" : ""}</span>
      </p>
      {editing ? (
        <div className="mt-1 flex flex-col gap-1.5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={2} aria-label="댓글 수정" className="w-full rounded-md border border-line-2 bg-surface-2 p-2 text-sm" />
          <div className="flex gap-2 text-xs">
            <button type="button" onClick={async () => { if (await onEdit(c, text)) setEditing(false); }} className="font-semibold text-red-ink">저장</button>
            <button type="button" onClick={() => setEditing(false)} className="text-muted">취소</button>
          </div>
        </div>
      ) : <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px]">{c.body}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted">
        <button type="button" onClick={() => onLike(c)} aria-pressed={c.liked}
          className={`inline-flex min-h-8 max-sm:min-h-11 items-center gap-1 rounded-full border px-2.5 ${c.liked ? "border-red text-red-ink" : "border-line-2"}`}>👍 {c.like_count || ""}<span className="sr-only">공감</span></button>
        {canAct && <button type="button" onClick={onReply} className="min-h-8 max-sm:min-h-11 px-2 hover:text-ink">답글</button>}
        {editable && !editing && <button type="button" onClick={() => setEditing(true)} className="min-h-8 max-sm:min-h-11 px-2 hover:text-ink">수정</button>}
        {c.is_mine && <button type="button" onClick={() => onDelete(c)} className="min-h-8 max-sm:min-h-11 px-2 hover:text-ink">삭제</button>}
        {canAct && !c.is_mine && (
          <span className="relative">
            <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} className="min-h-8 max-sm:min-h-11 px-2 hover:text-ink">신고</button>
            {menu && (
              <span className="absolute left-0 z-20 mt-1 flex w-36 flex-col rounded-md border border-line bg-surface p-1 shadow-lg">
                {REASONS.map(([k, label]) => (
                  <button key={k} type="button" onClick={() => { onReport(c, k); setMenu(false); }} className="rounded px-2 py-1.5 text-left hover:bg-surface-2">{label}</button>
                ))}
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
