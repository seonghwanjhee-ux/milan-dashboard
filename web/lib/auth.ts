"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

/**
 * 브라우저 전용 Supabase 클라이언트 (로그인 세션 포함). 페이지는 서버에서 캐시된 채로 그리고,
 * 로그인·댓글·평점 같은 사람마다 다른 부분만 브라우저에서 이 클라이언트로 부른다.
 * 쓰기는 모두 DB 함수(RPC)가 auth.uid()로 검사한다 (supabase/migrations/20261203000000_community.sql).
 */
let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "milanhub-auth" },
  });
  return client;
}

export type Profile = { id: string; nickname: string; provider: string; role: "user" | "admin"; suspended_until: string | null; created_at: string };
export type Provider = "google" | "kakao";

/** 로그인 상태. profile이 null이고 session이 있으면 가입 마무리(/welcome) 전 */
export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = async (s: Session | null) => {
      if (!alive) return;
      setSession(s);
      if (!s) { setProfile(null); setLoading(false); return; }
      const { data } = await sb().from("profiles").select("id,nickname,provider,role,suspended_until,created_at").eq("id", s.user.id).maybeSingle();
      if (alive) { setProfile((data as Profile) ?? null); setLoading(false); }
    };
    sb().auth.getSession().then(({ data }) => load(data.session));
    const { data: sub } = sb().auth.onAuthStateChange((_e, s) => { load(s); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  return { session, profile, loading, refresh: async () => { const { data } = await sb().auth.getSession(); setSession(data.session); } };
}

const NEXT_KEY = "milanhub:after-login";

/** 소셜 로그인 시작. 돌아올 페이지를 기억해 두고 /auth/callback 으로 받는다 */
export async function signIn(provider: Provider, next: string) {
  try { sessionStorage.setItem(NEXT_KEY, next); } catch { /* 저장이 막혀도 홈으로 돌아온다 */ }
  await sb().auth.signInWithOAuth({
    // 카카오는 Supabase 기본 제공자를 쓰지 않는다: 기본 제공자가 이메일·프로필 사진을 항상 함께 요청해서
    // 동의 항목을 닉네임만 둔 앱에서 KOE205가 난다. 대신 커스텀 OIDC 제공자(custom:kakao, 범위 = 닉네임)로 로그인.
    provider: (provider === "kakao" ? "custom:kakao" : provider) as Parameters<SupabaseClient["auth"]["signInWithOAuth"]>[0]["provider"],
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
}

export function afterLoginPath(): string {
  try {
    const v = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return v && v.startsWith("/") && !v.startsWith("//") ? v : "/";
  } catch { return "/"; }
}

export async function signOut() {
  await sb().auth.signOut();
}

/** DB 함수 오류 → 한국어 안내 */
const ERRORS: Record<string, string> = {
  "login required": "로그인이 필요해요",
  "signup required": "가입을 마쳐야 쓸 수 있어요",
  "suspended": "이용이 잠시 정지된 계정이에요",
  "too fast": "조금 천천히! 잠시 뒤에 다시 써 주세요",
  "hourly limit": "한 시간에 쓸 수 있는 댓글 수(30개)를 넘었어요",
  "thread closed": "지금은 글을 쓸 수 없는 스레드예요",
  "bad body": "1~1000자로 써 주세요",
  "bad nickname": "닉네임은 한글·영문·숫자·_ 2~12자예요",
  "nickname taken": "이미 쓰는 닉네임이에요",
  "age not confirmed": "만 14세 이상만 가입할 수 있어요",
  "cannot edit": "작성 후 10분이 지나 수정할 수 없어요",
  "rating closed": "평점은 경기 후 72시간까지만 줄 수 있어요",
  "player did not play": "이 경기에 뛴 선수만 평가할 수 있어요",
};
export function errorText(message: string | undefined): string {
  if (!message) return "잠시 뒤 다시 해 주세요";
  return ERRORS[message] ?? "처리하지 못했어요. 잠시 뒤 다시 해 주세요";
}
