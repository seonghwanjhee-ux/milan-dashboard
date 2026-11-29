import Link from "next/link";
import type { SquadPlayer } from "@/lib/data";
import { initials, num, plainDate } from "@/lib/format";
import { COMPETITION, injuryKo, POSITION_ABBR } from "@/lib/labels";
import { yellowWarnings } from "@/lib/status";
import { CrestSlot } from "@/components/brand";

const TILTS = [-1, 1, -0.5, 0.8];

/** 앨범에 붙일 이름: 한국어 이름이 있으면 그것, 없으면 성(마지막 단어) */
function cardName(p: SquadPlayer): string {
  if (p.name_ko) return p.name_ko;
  const parts = p.name.split(" ");
  return parts.length > 1 ? parts.slice(1).join(" ") : p.name;
}

function status(p: SquadPlayer): { text: string; color: string } {
  if (p.absence) {
    const until = p.absence.until_on ? `${plainDate(p.absence.until_on, false)} 복귀 예상` : "복귀일 미정";
    const why = p.absence.kind === "suspension" ? "징계" : injuryKo(p.absence.reason);
    return { text: `${why} · ${until}`, color: "text-stamp-red" };
  }
  const w = yellowWarnings(p.statsByComp)[0];
  if (w) return { text: `${COMPETITION[w.code] ?? w.code} 경고 ${w.yellows}장 · 다음 경고 시 결장`, color: "text-stamp-amber" };
  return { text: "출전 가능", color: "text-stamp-green" };
}

/**
 * 홈에 보여줄 4명: 출전시간이 가장 많은 3명 + 결장·경고 주의 선수 중 가장 많이 뛴 1명.
 * 주의할 선수가 없으면 출전시간 4위.
 */
export function pickFeatured(squad: SquadPlayer[]): SquadPlayer[] {
  const byMinutes = [...squad].sort((a, b) => (b.total?.minutes ?? 0) - (a.total?.minutes ?? 0));
  const top = byMinutes.slice(0, 3);
  const flagged = byMinutes.find((p) => !top.includes(p) && (p.absence || yellowWarnings(p.statsByComp).length));
  return [...top, flagged ?? byMinutes[3]].filter(Boolean);
}

export function StickerCard({ p, index, season }: { p: SquadPlayer; index: number; season: number }) {
  const st = status(p);
  const s = p.total;
  const isGk = p.position_group === "GK";
  const stats = isGk
    ? [["출장", s?.appearances], ["분", s?.minutes], ["경고", s?.yellow_cards]]
    : [["골", s?.goals], ["도움", s?.assists], ["분", s?.minutes]];
  return (
    <Link href={`/players/${p.id}`} className="group flex flex-col rounded-xl bg-cream p-2.5 text-paper-ink transition-transform hover:-translate-y-1"
      style={{ transform: `rotate(${TILTS[index % TILTS.length]}deg)` }}>
      <div className="relative h-[270px] overflow-hidden rounded-md bg-red">
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[34%] bg-black" />
        <div aria-hidden className="absolute inset-0" style={{ background: "radial-gradient(circle at 50% 38%, rgba(255,255,255,0.22), rgba(255,255,255,0) 58%)" }} />
        <span className="tabular absolute left-2.5 top-2.5 rounded-[3px] bg-cream px-[7px] py-0.5 text-[13px] font-bold">N. {String(index + 1).padStart(2, "0")}</span>
        <CrestSlot w={34} h={42} label={"엠블\n럼"} tone="onRed" className="absolute right-2.5 top-2.5" />
        <div aria-hidden className="absolute bottom-0 left-1/2 flex h-[190px] w-[150px] -translate-x-1/2 items-center justify-center rounded-t-[75px] border-[1.5px] border-b-0 border-dashed border-white/85 font-display text-5xl text-white/90">
          {initials(p.name)}
        </div>
        {p.absence && (
          <span className="absolute -right-1.5 top-[54px] rotate-[8deg] border-2 border-stamp-red bg-white px-3 py-[5px] font-han text-sm text-stamp-red">
            {p.absence.kind === "suspension" ? "징계" : "부상"}
          </span>
        )}
        <div className="absolute -left-1.5 -right-1.5 bottom-4 flex -rotate-3 items-baseline justify-between gap-2 bg-cream px-4 pb-[5px] pt-1.5">
          <span className="truncate font-display text-[26px] leading-[1.05] group-hover:text-red">{cardName(p)}</span>
          <span className="font-display text-[26px] leading-[1.05] text-red">{p.shirt_number ?? ""}</span>
        </div>
      </div>
      <div className="flex justify-between px-1 pb-2 pt-2.5 font-label text-[15px] font-semibold text-[#444]">
        <span>{p.position ? POSITION_ABBR[p.position] ?? p.position : "—"}{p.age != null ? ` · ${p.age}세` : ""}</span>
        <span>Stagione {season}-{String(season + 1).slice(2)}</span>
      </div>
      <div className="grid grid-cols-3 border-y-[1.5px] border-paper-ink text-center font-label">
        {stats.map(([label, v], i) => (
          <div key={label as string} className={`py-1.5 ${i === 1 ? "border-x border-[#cfcfcf]" : ""}`}>
            <p className="text-xs text-[#555]">{label}</p>
            <p className="text-2xl font-bold">{v == null ? "—" : num(v as number)}</p>
          </div>
        ))}
      </div>
      <p className={`mx-1 mb-0.5 mt-2 text-xs font-bold ${st.color}`}>{st.text}</p>
    </Link>
  );
}
