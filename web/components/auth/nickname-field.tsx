"use client";

import { useEffect, useState } from "react";
import { sb } from "@/lib/auth";

export type NickState = "empty" | "invalid" | "checking" | "taken" | "ok" | "same";

/** 형식 오류를 구체적으로 (무엇 때문에 안 되는지) */
export function nicknameProblem(v: string): string | null {
  if (!v) return null;
  if (/\s/.test(v)) return "띄어쓰기는 쓸 수 없어요";
  if (/[ㄱ-ㅎㅏ-ㅣ]/.test(v)) return "ㅋ·ㅁ처럼 자음·모음만 있는 글자는 안 돼요";
  if (/[^가-힣A-Za-z0-9_]/.test(v)) return "한글·영문·숫자·_ 만 쓸 수 있어요";
  if (v.length < 2) return "2자 이상";
  if (v.length > 12) return `12자까지 (지금 ${v.length}자)`;
  return null;
}

/**
 * 닉네임 입력칸: 쓰는 동안 형식을 바로 알려주고, 형식이 맞으면 0.4초 뒤 중복 확인.
 * current = 지금 내 닉네임 (바꾸기 화면에서 그대로면 '지금 닉네임').
 */
export function NicknameField({ value, onChange, onState, current }: {
  value: string; onChange: (v: string) => void; onState?: (s: NickState) => void; current?: string;
}) {
  const [state, setState] = useState<NickState>("empty");
  const problem = nicknameProblem(value);

  useEffect(() => {
    let alive = true;
    const v = value.trim();
    const next: NickState | null = !v ? "empty" : nicknameProblem(v) ? "invalid" : current && v.toLowerCase() === current.toLowerCase() ? "same" : null;
    const t = setTimeout(async () => {
      if (next) { if (alive) { setState(next); onState?.(next); } return; }
      if (alive) { setState("checking"); onState?.("checking"); }
      const { data } = await sb().rpc("nickname_available", { p_nickname: v });
      const s: NickState = data ? "ok" : "taken";
      if (alive) { setState(s); onState?.(s); }
    }, next ? 0 : 400);
    return () => { alive = false; clearTimeout(t); };
  }, [value, current, onState]);

  const msg = problem ?? (state === "checking" ? "확인 중…" : state === "taken" ? "이미 누가 쓰고 있어요" : state === "ok" ? "쓸 수 있어요" : state === "same" ? "지금 닉네임" : "");
  const tone = problem || state === "taken" ? "text-red-ink" : state === "ok" ? "text-good" : "text-muted";
  return (
    <div className="flex flex-col gap-1.5">
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={20} aria-label="닉네임" aria-invalid={!!problem || state === "taken"}
        aria-describedby="nick-msg" className="min-h-11 rounded-md border border-line-2 bg-surface-2 px-3" placeholder="예: 밀란팬, rossoneri_99" />
      <p id="nick-msg" className={`min-h-4 text-xs ${tone}`} role="status">{msg || "한글·영문·숫자·_ 2~12자"}</p>
    </div>
  );
}
