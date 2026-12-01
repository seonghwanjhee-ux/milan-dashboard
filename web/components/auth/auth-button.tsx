"use client";

import Link from "next/link";
import { LoginLink } from "@/components/auth/login-link";
import { useState } from "react";
import { signOut, useAuth } from "@/lib/auth";

/** 헤더 오른쪽: 로그인 전 [로그인], 가입 마무리 전 [가입 마치기], 로그인 후 닉네임 메뉴 */
export function AuthButton() {
  const { session, profile, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const cls = "inline-flex min-h-9 items-center rounded-md border border-line-2 px-3 text-sm font-semibold hover:border-red";
  if (loading) return <span className="inline-block h-9 w-16" aria-hidden />;
  if (!session) return <LoginLink className={cls}>로그인</LoginLink>;
  if (!profile) return <Link href="/welcome" className={`${cls} border-red text-red-ink`}>가입 마치기</Link>;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={cls}>{profile.nickname} ▾</button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-40 rounded-md border border-line bg-surface p-1 shadow-lg" onClick={() => setOpen(false)}>
          <Link href="/me" className="block rounded px-3 py-2 text-sm hover:bg-surface-2">내 정보</Link>
          <Link href="/ranking" className="block rounded px-3 py-2 text-sm hover:bg-surface-2">예측 랭킹</Link>
          {profile.role === "admin" && <Link href="/admin" className="block rounded px-3 py-2 text-sm hover:bg-surface-2">관리</Link>}
          <button type="button" onClick={() => signOut()} className="block w-full rounded px-3 py-2 text-left text-sm text-muted hover:bg-surface-2">로그아웃</button>
        </div>
      )}
    </div>
  );
}
