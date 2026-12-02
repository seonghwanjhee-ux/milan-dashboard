"use client";

import { Scoped } from "@/components/scope-chip";
import Image from "next/image";
import Link from "next/link";
import { usePref } from "@/lib/prefs";
import { SectionLabel } from "@/components/ui";

const NONE: number[] = [];

export function useFavorites(): [number[], (id: number) => void] {
  const [ids, set] = usePref<number[]>("favorites", NONE);
  const toggle = (id: number) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return [ids, toggle];
}

/** 별표 (즐겨찾기 선수). 이 브라우저에만 저장 */
export function FavoriteButton({ id, name, className = "" }: { id: number; name: string; className?: string }) {
  const [ids, toggle] = useFavorites();
  const on = ids.includes(id);
  return (
    <button type="button" onClick={() => toggle(id)} aria-pressed={on}
      aria-label={on ? `${name} 즐겨찾기 해제` : `${name} 즐겨찾기`} title={on ? "즐겨찾기 해제" : "즐겨찾기 (이 브라우저에만 저장)"}
      className={`relative flex h-7 w-7 items-center justify-center rounded-full text-base leading-none shadow transition-colors before:absolute before:-inset-2 before:content-[''] ${on ? "bg-[#f2c200] text-black" : "bg-black/55 text-white/80 hover:text-white"} ${className}`}>
      {on ? "★" : "☆"}
    </button>
  );
}

export type FavPlayer = {
  id: number; name: string; shirt: number | null; photoUrl: string | null; pos: string;
  goals: number; assists: number; minutes: number; sa: { goals: number; assists: number; minutes: number }; status: string; statusTone: "good" | "warn" | "bad";
};

/** 홈 맨 위: 즐겨찾기한 선수만 모아 보기. 아무도 없으면 안 보임 */
export function FavoritesStrip({ players }: { players: FavPlayer[] }) {
  const [ids, toggle] = useFavorites();
  const mine = ids.map((id) => players.find((p) => p.id === id)).filter((p): p is FavPlayer => !!p);
  if (mine.length === 0) return null;
  const tone = { good: "text-good", warn: "text-warn", bad: "text-red-ink" };
  return (
    <section className="flex flex-col gap-[18px]">
      <SectionLabel title="I MIEI PREFERITI" ko="즐겨찾기" sub="내가 별표한 선수 · 이 브라우저에만 저장" />
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
        {mine.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full bg-red">
              {p.photoUrl
                ? <Image src={p.photoUrl} alt="" fill sizes="56px" className="object-cover object-top" />
                : <span className="flex h-full items-center justify-center font-display text-xl text-white">{p.shirt ?? ""}</span>}
            </span>
            <div className="min-w-0 flex-1">
              <Link href={`/players/${p.id}`} className="block truncate font-bold hover:text-red-ink">
                <span className="tabular mr-1 text-xs text-muted">{p.shirt ?? "-"}</span>{p.name}
              </Link>
              <p className="tabular text-xs text-muted">{p.pos} · <Scoped sa={`${p.sa.goals}골 ${p.sa.assists}도움 · ${p.sa.minutes}′`} all={`${p.goals}골 ${p.assists}도움 · ${p.minutes}′`} /></p>
              <p className={`text-xs font-semibold ${tone[p.statusTone]}`}>{p.status}</p>
            </div>
            <button type="button" onClick={() => toggle(p.id)} aria-label={`${p.name} 즐겨찾기 해제`} className="self-start text-lg leading-none text-[#f2c200] hover:opacity-70">★</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
