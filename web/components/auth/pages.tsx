"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { afterLoginPath, errorText, sb, signIn, signOut, useAuth, type Provider } from "@/lib/auth";
import { SITE } from "@/lib/site";
import { NicknameField, type NickState } from "./nickname-field";

const btn = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-4 font-semibold";

/** /login: 소셜 로그인 버튼 */
export function LoginPanel() {
  const next = useSearchParams().get("next") ?? "/";
  const [busy, setBusy] = useState<Provider | null>(null);
  const go = async (p: Provider) => { setBusy(p); await signIn(p, next); };
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-3 rounded-lg border border-line bg-surface p-6">
      <p className="text-sm text-muted">댓글 · 팬 평점 · 예측 랭킹</p>
      <button type="button" onClick={() => go("google")} disabled={!!busy}
        className="relative flex min-h-12 w-full items-center justify-center rounded-md border border-[#747775] bg-white px-4 font-[Roboto,system-ui,sans-serif] text-[15px] font-medium text-[#1f1f1f] disabled:opacity-60">
        <GoogleLogo className="absolute left-4 h-5 w-5" />{busy === "google" ? "이동 중…" : "Google 계정으로 로그인"}
      </button>
      <button type="button" onClick={() => go("kakao")} disabled={!!busy}
        className="relative flex min-h-12 w-full items-center justify-center rounded-xl bg-[#FEE500] px-4 text-[15px] font-semibold text-black/85 disabled:opacity-60">
        <KakaoSymbol className="absolute left-4 h-5 w-5" />{busy === "kakao" ? "이동 중…" : "카카오 로그인"}
      </button>
      <p className="text-xs leading-relaxed text-muted">
        받는 정보는 소셜 계정 고유 번호와 닉네임뿐이에요. 자세한 내용은 <Link href="/privacy" className="underline">개인정보처리방침</Link>.
        만 14세 미만은 가입할 수 없어요.
      </p>
    </div>
  );
}

/** /auth/callback: 소셜 로그인에서 돌아온 곳. 세션이 잡히면 가입 여부에 따라 이동 */
export function AuthCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const urlError = params.get("error_description") ?? params.get("error");
  const [timeoutError, setTimeoutError] = useState("");
  const error = urlError ?? timeoutError;
  useEffect(() => {
    if (urlError) return;
    let done = false;
    const route = async (userId: string) => {
      if (done) return; done = true;
      const { data } = await sb().from("profiles").select("id").eq("id", userId).maybeSingle();
      router.replace(data ? afterLoginPath() : "/welcome");
    };
    // 주소의 code를 세션으로 바꾸는 건 클라이언트가 자동으로 한다 (detectSessionInUrl)
    sb().auth.getSession().then(({ data }) => { if (data.session) route(data.session.user.id); });
    const { data: sub } = sb().auth.onAuthStateChange((_e, s) => { if (s) route(s.user.id); });
    const t = setTimeout(() => { if (!done) setTimeoutError("로그인 정보를 받지 못했어요"); }, 10000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, [urlError, router]);
  return (
    <p className="py-16 text-center text-muted">
      {error ? <>로그인하지 못했어요 ({error}). <Link href="/login" className="underline">다시 시도</Link></> : "로그인하는 중…"}
    </p>
  );
}

/** /welcome: 닉네임·만 14세·약관 */
export function WelcomeForm() {
  const router = useRouter();
  const { session, profile, loading } = useAuth();
  const meta = (session?.user.user_metadata ?? {}) as Record<string, string>;
  const guess = (meta.name ?? meta.full_name ?? meta.nickname ?? "").replace(/[^가-힣A-Za-z0-9_]/g, "").slice(0, 12);
  const [typed, setNickname] = useState<string | null>(null);
  const nickname = typed ?? (guess.length >= 2 ? guess : "");
  const [nick, setNick] = useState<NickState>("empty");
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (profile) router.replace(afterLoginPath()); }, [profile, router]);

  if (loading) return <p className="py-16 text-center text-muted">불러오는 중…</p>;
  if (!session) return <p className="py-16 text-center">먼저 <Link href="/login?next=/welcome" className="underline">로그인</Link>해 주세요.</p>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setBusy(true);
    const { error: err } = await sb().rpc("complete_signup", { p_nickname: nickname.trim(), p_age_ok: age, p_terms_version: SITE.termsVersion });
    setBusy(false);
    if (err) { setError(errorText(err.message)); return; }
    window.location.replace(afterLoginPath());
  };
  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-sm flex-col gap-4 rounded-lg border border-line bg-surface p-6">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">닉네임</span>
        <NicknameField value={nickname} onChange={setNickname} onState={setNick} />
      </div>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} className="mt-1 h-4 w-4 accent-red" required />
        <span><b>[필수]</b> 만 14세 이상입니다</span>
      </label>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1 h-4 w-4 accent-red" required />
        <span><b>[필수]</b> <Link href="/terms" target="_blank" className="underline">이용약관</Link>과 <Link href="/privacy" target="_blank" className="underline">개인정보처리방침</Link>에 동의합니다</span>
      </label>
      {error && <p className="text-sm text-red-ink" role="alert">{error}</p>}
      <button type="submit" disabled={busy || !age || !terms || nick !== "ok"} className={`${btn} bg-red text-white disabled:opacity-50`}>{busy ? "저장 중…" : "가입 마치기"}</button>
      <button type="button" onClick={() => signOut().then(() => router.replace("/"))} className="text-xs text-muted underline">가입하지 않고 나가기</button>
    </form>
  );
}

type MyPrediction = { match_id: number; opponent_name: string; kickoff_at: string; milan: number; opp: number; milan_goals: number | null; opponent_goals: number | null };
type MyComment = { id: number; body: string; status: string; created_at: string; thread_title: string; kind: string; target_key: string };
type MyFormation = { id: number; formation: string; players: number[]; name: string | null; created_at: string };

/** /me: 닉네임 변경 · 내 예측 · 내 포메이션 · 내 댓글 · 탈퇴 */
export function MyPage() {
  const router = useRouter();
  const { session, profile, loading } = useAuth();
  const [typed, setNickname] = useState<string | null>(null);
  const nickname = typed ?? profile?.nickname ?? "";
  const [msg, setMsg] = useState("");
  const [nick, setNick] = useState<NickState>("same");
  const [preds, setPreds] = useState<MyPrediction[]>([]);
  const [comments, setComments] = useState<MyComment[]>([]);
  const [forms, setForms] = useState<MyFormation[]>([]);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!profile) return;
    sb().rpc("my_predictions").then(({ data }) => setPreds((data as MyPrediction[]) ?? []));
    sb().rpc("my_comments").then(({ data }) => setComments((data as MyComment[]) ?? []));
    sb().from("saved_formations").select("id,formation,players,name,created_at").order("created_at", { ascending: false })
      .then(({ data }) => setForms((data as MyFormation[]) ?? []));
  }, [profile]);

  if (loading) return <p className="py-16 text-center text-muted">불러오는 중…</p>;
  if (!session) return <p className="py-16 text-center"><Link href="/login?next=/me" className="underline">로그인</Link>해 주세요.</p>;
  if (!profile) return <p className="py-16 text-center"><Link href="/welcome" className="underline">가입을 마쳐</Link> 주세요.</p>;

  const rename = async () => {
    const { error } = await sb().rpc("update_nickname", { p_nickname: nickname.trim() });
    setMsg(error ? errorText(error.message) : "닉네임을 바꿨어요");
  };
  const removeForm = async (id: number) => {
    await sb().from("saved_formations").delete().eq("id", id);
    setForms((f) => f.filter((x) => x.id !== id));
  };
  const withdraw = async () => {
    const { error } = await sb().rpc("delete_my_account");
    if (error) { setMsg("탈퇴하지 못했어요. 잠시 뒤 다시 해 주세요"); return; }
    await signOut();
    router.replace("/");
  };
  const points = (p: MyPrediction) => p.milan_goals == null ? null
    : p.milan === p.milan_goals && p.opp === p.opponent_goals ? 3 : Math.sign(p.milan - p.opp) === Math.sign(p.milan_goals - (p.opponent_goals ?? 0)) ? 1 : 0;

  const card = "rounded-lg border border-line bg-surface p-5";
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className={card}>
        <h2 className="mb-3 text-lg font-bold">내 정보</h2>
        <p className="mb-3 text-sm text-muted">{profile.provider.includes("kakao") ? "카카오" : profile.provider === "google" ? "구글" : profile.provider} 계정 · {profile.created_at.slice(0, 10)} 가입</p>
        <div className="flex items-start gap-2">
          <div className="flex-1"><NicknameField value={nickname} onChange={setNickname} onState={setNick} current={profile.nickname} /></div>
          <button type="button" onClick={rename} disabled={nick !== "ok"} className="min-h-11 rounded-md border border-line-2 px-4 text-sm font-semibold hover:border-red disabled:opacity-40">바꾸기</button>
        </div>
        {msg && <p className="mt-2 text-sm text-muted" role="status">{msg}</p>}
      </section>

      <section className={card}>
        <h2 className="mb-3 flex items-baseline justify-between text-lg font-bold">내 승부 예측 <Link href="/ranking" className="text-xs font-semibold text-red-ink">랭킹 →</Link></h2>
        {preds.length === 0 ? <p className="text-sm text-muted">아직 없음</p> : (
          <ul className="divide-y divide-line text-sm">
            {preds.map((p) => (
              <li key={p.match_id} className="flex justify-between py-2">
                <span>{p.opponent_name}전 · 예측 <b className="tabular">{p.milan}:{p.opp}</b></span>
                <span className="tabular text-muted">{p.milan_goals == null ? "경기 전" : `결과 ${p.milan_goals}:${p.opponent_goals} · ${points(p)}점`}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-3 flex items-baseline justify-between text-lg font-bold">내 포메이션 <Link href="/formation" className="text-xs font-semibold text-red-ink">새로 짜기 →</Link></h2>
        {forms.length === 0 ? <p className="text-sm text-muted">아직 없음</p> : (
          <ul className="divide-y divide-line text-sm">
            {forms.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 py-2">
                <Link href={`/formation?f=${f.formation}&p=${f.players.join(",")}`} className="hover:text-red-ink">{f.name || f.formation} <span className="text-xs text-muted">{f.created_at.slice(0, 10)}</span></Link>
                <button type="button" onClick={() => removeForm(f.id)} className="text-xs text-muted underline">지우기</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-bold">내 댓글</h2>
        {comments.length === 0 ? <p className="text-sm text-muted">아직 없음</p> : (
          <ul className="divide-y divide-line text-sm">
            {comments.slice(0, 20).map((c) => (
              <li key={c.id} className="py-2">
                <Link href={`/t/${c.kind}/${encodeURIComponent(c.target_key)}`} className="text-xs text-muted hover:text-ink">{c.thread_title}</Link>
                <p className="truncate">{c.status === "deleted" ? <span className="text-muted">삭제한 댓글</span> : c.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${card} lg:col-span-2`}>
        <h2 className="mb-2 text-lg font-bold">탈퇴</h2>
        <p className="text-sm text-muted">
          탈퇴하면 계정과 닉네임, 공감·신고, 저장한 포메이션이 지워져요. <b className="text-ink">쓴 댓글은 지워지지 않고 작성자가 &ldquo;탈퇴한 사용자&rdquo;로 바뀌어요.</b>
          지우고 싶은 댓글은 탈퇴 전에 직접 삭제해 주세요. 팬 평점·예측은 누구 것인지 알 수 없게 통계에만 남아요.
        </p>
        {!confirm ? (
          <button type="button" onClick={() => setConfirm(true)} className="mt-3 min-h-11 rounded-md border border-red px-4 text-sm font-semibold text-red-ink">탈퇴하기</button>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">정말 탈퇴할까요? 되돌릴 수 없어요.</span>
            <button type="button" onClick={withdraw} className="min-h-11 rounded-md bg-red px-4 text-sm font-semibold text-white">탈퇴</button>
            <button type="button" onClick={() => setConfirm(false)} className="min-h-11 rounded-md border border-line-2 px-4 text-sm">취소</button>
          </div>
        )}
      </section>
    </div>
  );
}

/** 구글 공식 'G' 로고 (로그인 버튼 가이드의 4색 그대로) */
function GoogleLogo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** 카카오 말풍선 심볼 (검정) */
function KakaoSymbol({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 18 18" className={className} aria-hidden>
      <path fill="#000" d="M9 1.5C4.58 1.5 1 4.32 1 7.8c0 2.25 1.5 4.22 3.75 5.33-.16.59-.6 2.13-.69 2.46-.11.41.15.41.32.3.13-.09 2.06-1.4 2.9-1.96.56.08 1.13.12 1.72.12 4.42 0 8-2.82 8-6.3S13.42 1.5 9 1.5z" />
    </svg>
  );
}
