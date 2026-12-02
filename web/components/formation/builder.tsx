"use client";

import { sb, useAuth } from "@/lib/auth";
import { useMemo, useState } from "react";
import { encodeLineup, FORMATIONS, formationSlots, type Formation } from "@/lib/formation";

export type BuilderPlayer = {
  id: number; name: string; shirt: number | null; group: "GK" | "DF" | "MF" | "FW" | null; pos: string;
  minutes: number; unavailable: string | null;
};

const GROUPS = [["GK", "골키퍼"], ["DF", "수비수"], ["MF", "미드필더"], ["FW", "공격수"]] as const;

/**
 * 내 포메이션 만들기. 칸을 누르고 선수를 누르면 들어간다 (데스크톱은 끌어다 놓기도 됨).
 * 결과는 주소(링크)에 담아 공유하고, 이미지로 저장할 수 있다. 서버에는 아무것도 보내지 않는다.
 */
export function FormationBuilder({ players, title, onSubmit, initial }: {
  players: BuilderPlayer[]; title?: string; initial?: { f: Formation; picks: (number | null)[] } | null;
  onSubmit?: { label: string; run: (f: Formation, picks: number[]) => Promise<string> };
}) {
  // 공유 링크로 들어오면(서버가 주소를 읽어 initial로 넘김) 그 배치로 시작
  const [f, setF] = useState<Formation>(initial?.f ?? "4-3-3");
  const [picks, setPicks] = useState<(number | null)[]>(initial?.picks ?? Array(11).fill(null));
  const [active, setActive] = useState<number | null>(initial ? null : 0);
  const [msg, setMsg] = useState<string>("");
  // 휴대폰: 칸을 누르면 그 포지션 선수 목록이 아래에서 올라온다 (목록까지 스크롤하지 않게)
  const [sheet, setSheet] = useState(false);
  const pickSlot = (i: number) => {
    setActive(i);
    if (window.matchMedia("(max-width: 1023px)").matches) setSheet(true);
  };
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const slots = formationSlots(f);

  function assign(slot: number, id: number) {
    setPicks((prev) => {
      const next = [...prev];
      const from = next.indexOf(id);
      if (from >= 0) next[from] = next[slot];   // 이미 다른 칸에 있으면 자리 바꾸기
      next[slot] = id;
      return next;
    });
    // 다음 빈 칸으로
    const nextEmpty = picks.findIndex((p, i) => i !== slot && p === null);
    setActive(nextEmpty >= 0 ? nextEmpty : null);
  }

  function autoFill() {
    // 칸의 포지션에 맞춰 출전시간이 많은 출전 가능 선수부터
    const used = new Set<number>();
    const next = slots.map((s) => {
      const pick = players.filter((p) => p.group === s.group && !p.unavailable && !used.has(p.id)).sort((a, b) => b.minutes - a.minutes)[0];
      if (pick) used.add(pick.id);
      return pick?.id ?? null;
    });
    setPicks(next);
    setActive(null);
  }

  async function share() {
    const url = `${window.location.origin}/formation?${encodeLineup(f, picks)}`;
    window.history.replaceState(null, "", `/formation?${encodeLineup(f, picks)}`);
    try { await navigator.clipboard.writeText(url); setMsg("링크를 복사했어요"); } catch { setMsg("주소창의 링크를 복사해 공유하세요"); }
  }

  async function saveImage() {
    const svg = pitchSvg(f, picks.map((id) => (id ? byId.get(id) ?? null : null)), title);
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 900; canvas.height = 1260;
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `rossoneri-kr-${f}.png`;
    a.click();
  }

  const filled = picks.filter(Boolean).length;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="formation" className="text-sm text-muted">포메이션</label>
          <select id="formation" value={f} onChange={(e) => setF(e.target.value as Formation)}
            className="rounded border border-line-2 bg-surface-2 px-2 py-1.5 font-label text-[17px] font-semibold">
            {FORMATIONS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <span className="ml-auto text-sm text-muted">{filled}/11</span>
        </div>

        <div className="relative aspect-[68/96] w-full overflow-hidden rounded-lg border border-line-2"
          style={{ background: "repeating-linear-gradient(180deg, #16301f 0 8.33%, #1a3a25 8.33% 16.66%)" }}>
          <div aria-hidden className="absolute inset-[3%] rounded-sm border-2 border-white/35">
            <div className="absolute inset-x-0 top-1/2 border-t-2 border-white/35" />
            <div className="absolute left-1/2 top-1/2 aspect-square w-[28%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/35" />
            <div className="absolute left-1/2 top-0 h-[16%] w-[58%] -translate-x-1/2 border-2 border-t-0 border-white/35" />
            <div className="absolute bottom-0 left-1/2 h-[16%] w-[58%] -translate-x-1/2 border-2 border-b-0 border-white/35" />
          </div>
          {slots.map((s, i) => {
            const p = picks[i] ? byId.get(picks[i]!) : undefined;
            return (
              <button key={i} type="button" onClick={() => pickSlot(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { const id = Number(e.dataTransfer.getData("text/plain")); if (id) assign(i, id); }}
                aria-label={p ? `${i + 1}번 칸 ${p.name} (바꾸려면 누르기)` : `${i + 1}번 칸 (${s.group}) 비어 있음`}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
                style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                <span className={`flex h-9 w-9 items-center justify-center rounded-full border-2 font-display text-base leading-none shadow-md ${
                  active === i ? "border-[#f2c200] ring-2 ring-[#f2c200]/60" : "border-white"} ${p ? (p.unavailable ? "bg-[#5a5a5a] text-white" : "bg-red text-white") : "border-dashed bg-black/40 text-white/80"}`}>
                  {p ? p.shirt ?? "" : "+"}
                </span>
                <span className="mt-0.5 max-w-[84px] truncate rounded bg-black/75 px-1.5 py-px text-[11px] font-bold leading-tight text-white">
                  {p ? p.name : s.group}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={autoFill} className="rounded bg-surface-2 px-3 py-1.5 text-sm max-sm:min-h-11 hover:bg-line">자동 채우기</button>
          <button type="button" onClick={() => { setPicks(Array(11).fill(null)); setActive(0); }} className="rounded bg-surface-2 px-3 py-1.5 text-sm max-sm:min-h-11 hover:bg-line">비우기</button>
          <button type="button" onClick={share} disabled={!filled} className="rounded bg-surface-2 px-3 py-1.5 text-sm max-sm:min-h-11 hover:bg-line disabled:opacity-40">링크 복사</button>
          <button type="button" onClick={saveImage} disabled={!filled} className="rounded bg-surface-2 px-3 py-1.5 text-sm max-sm:min-h-11 hover:bg-line disabled:opacity-40">이미지 저장</button>
          <SaveFormation formation={f} picks={picks} onDone={setMsg} />
          {onSubmit && (
            <button type="button" disabled={filled < 11}
              onClick={async () => setMsg(await onSubmit.run(f, picks as number[]))}
              className="rounded bg-red px-3 py-1.5 text-sm font-semibold text-white max-sm:min-h-11 hover:bg-red/90 disabled:opacity-40">
              {onSubmit.label}
            </button>
          )}
        </div>
        {msg && <p role="status" className="text-sm text-good">{msg}</p>}
      </div>

      {sheet && active != null && (
        <PlayerSheet group={slots[active].group} slot={active} players={players} picks={picks}
          onPick={(id) => { assign(active, id); setSheet(false); }} onClose={() => setSheet(false)} />
      )}

      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          {active != null ? <>경기장의 <b className="text-ink">{active + 1}번 칸({slots[active].group})</b>에 넣을 선수를 누르세요.</> : "경기장의 칸을 먼저 누르세요."}
          {" "}회색은 부상·징계로 지금 못 뛰는 선수예요. 데스크톱에서는 선수를 칸으로 끌어다 놓아도 돼요.
        </p>
        {GROUPS.map(([g, label]) => (
          <div key={g}>
            <p className="mb-1.5 font-label text-[15px] font-semibold text-muted">{label}</p>
            <ul className="flex flex-wrap gap-1.5">
              {players.filter((p) => p.group === g).sort((a, b) => (a.shirt ?? 99) - (b.shirt ?? 99)).map((p) => {
                const inXI = picks.includes(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", String(p.id))}
                      onClick={() => active != null && assign(active, p.id)} title={p.unavailable ?? `${p.pos} · ${p.minutes}′`}
                      className={`flex items-center gap-1.5 rounded border px-2 py-1 text-sm max-sm:min-h-11 ${inXI ? "border-red bg-red-soft" : "border-line-2 hover:border-ink"} ${p.unavailable ? "opacity-50" : ""}`}>
                      <span className="tabular text-xs text-muted">{p.shirt ?? "-"}</span>{p.name}
                      {p.unavailable && <span className="text-[10px] text-red-ink">{p.unavailable}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 이미지 저장용 경기장 SVG (사진 없이 번호·이름만, 외부 글꼴 없이) */
function pitchSvg(f: Formation, xi: (BuilderPlayer | null)[], title?: string): string {
  const W = 680, H = 952, pad = 20;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const slots = formationSlots(f);
  const stripes = Array.from({ length: 12 }, (_, i) => `<rect x="0" y="${(i * H) / 12}" width="${W}" height="${H / 12}" fill="${i % 2 ? "#1a3a25" : "#16301f"}"/>`).join("");
  const line = "stroke='rgba(255,255,255,0.4)' stroke-width='3' fill='none'";
  const players = slots.map((s, i) => {
    const p = xi[i];
    const cx = pad + ((W - 2 * pad) * s.x) / 100, cy = pad + ((H - 2 * pad) * s.y) / 100;
    return `<circle cx="${cx}" cy="${cy}" r="24" fill="${p ? "#D3121B" : "rgba(0,0,0,0.4)"}" stroke="#fff" stroke-width="3"/>
      <text x="${cx}" y="${cy + 7}" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-size="20" fill="#fff">${p?.shirt ?? ""}</text>
      <rect x="${cx - 60}" y="${cy + 28}" width="120" height="24" rx="5" fill="rgba(0,0,0,0.75)"/>
      <text x="${cx}" y="${cy + 46}" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="15" fill="#fff">${esc(p?.name ?? s.group)}</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${stripes}
    <rect x="${pad}" y="${pad}" width="${W - 2 * pad}" height="${H - 2 * pad}" ${line}/>
    <line x1="${pad}" y1="${H / 2}" x2="${W - pad}" y2="${H / 2}" ${line}/>
    <circle cx="${W / 2}" cy="${H / 2}" r="${W * 0.13}" ${line}/>
    <rect x="${W * 0.21}" y="${pad}" width="${W * 0.58}" height="${H * 0.15}" ${line}/>
    <rect x="${W * 0.21}" y="${H - pad - H * 0.15}" width="${W * 0.58}" height="${H * 0.15}" ${line}/>
    <text x="${pad + 10}" y="${pad + 34}" font-family="Arial Black, Arial, sans-serif" font-size="26" fill="#fff">${esc(title ?? "MY MILAN XI")} · ${f}</text>
    <text x="${W - pad - 10}" y="${H - pad - 12}" text-anchor="end" font-family="sans-serif" font-size="13" fill="rgba(255,255,255,0.6)">ROSSONERI.KR</text>
    ${players}</svg>`;
}

/** 로그인하면 '내 포메이션'에 저장 (/me에서 다시 열기). 로그인 전엔 버튼이 로그인 안내로 */
function SaveFormation({ formation, picks, onDone }: { formation: Formation; picks: (number | null)[]; onDone: (m: string) => void }) {
  const { session, profile } = useAuth();
  const filled = picks.filter((x) => x != null).length;
  if (!session || !profile) {
    return <a href={session ? "/welcome" : "/login?next=/formation"} className="rounded bg-surface-2 px-3 py-1.5 text-sm max-sm:min-h-11 text-muted hover:bg-line">로그인하고 저장</a>;
  }
  const save = async () => {
    const { error } = await sb().from("saved_formations").insert({
      user_id: profile.id, formation, players: picks.filter((x): x is number => x != null),
      name: `${formation} · ${new Date().toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}`,
    });
    onDone(error ? "저장하지 못했어요 (최대 30개)" : "내 포메이션에 저장했어요 · 내 정보에서 볼 수 있어요");
  };
  return <button type="button" onClick={save} disabled={filled < 11} className="rounded bg-surface-2 px-3 py-1.5 text-sm max-sm:min-h-11 hover:bg-line disabled:opacity-40">내 포메이션 저장</button>;
}

/** 휴대폰용 선수 고르기 시트: 그 칸의 포지션이 먼저, 다른 포지션은 펼쳐서 */
function PlayerSheet({ group, slot, players, picks, onPick, onClose }: {
  group: string; slot: number; players: BuilderPlayer[]; picks: (number | null)[]; onPick: (id: number) => void; onClose: () => void;
}) {
  const chip = (p: BuilderPlayer) => {
    const inXI = picks.includes(p.id);
    return (
      <li key={p.id}>
        <button type="button" onClick={() => onPick(p.id)}
          className={`flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm ${inXI ? "border-red bg-red-soft" : "border-line-2"} ${p.unavailable ? "opacity-50" : ""}`}>
          <span className="tabular text-xs text-muted">{p.shirt ?? "-"}</span>{p.name}
          {p.unavailable && <span className="text-[10px] text-red-ink">{p.unavailable}</span>}
        </button>
      </li>
    );
  };
  const byShirt = (a: BuilderPlayer, b: BuilderPlayer) => (a.shirt ?? 99) - (b.shirt ?? 99);
  const mine = players.filter((p) => p.group === group).sort(byShirt);
  const others = players.filter((p) => p.group !== group).sort(byShirt);
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 lg:hidden" onClick={onClose}>
      <div role="dialog" aria-label={`${slot + 1}번 칸 선수 고르기`} onClick={(e) => e.stopPropagation()}
        className="max-h-[70vh] w-full overflow-y-auto rounded-t-2xl border-t border-line bg-surface p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-bold">{slot + 1}번 칸 · {group}</p>
          <button type="button" onClick={onClose} className="min-h-11 px-3 text-sm text-muted">닫기</button>
        </div>
        <ul className="flex flex-wrap gap-2">{mine.map(chip)}</ul>
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer py-2 text-sm text-muted">다른 포지션 선수</summary>
          <ul className="flex flex-wrap gap-2">{others.map(chip)}</ul>
        </details>
      </div>
    </div>
  );
}
