import { Scoped } from "@/components/scope-chip";
import Image from "next/image";
import Link from "next/link";
import type { SquadPlayer, SeasonStats } from "@/lib/data";
import { initials, num, plainDate } from "@/lib/format";
import { COMPETITION, injuryKo, POSITION_ABBR } from "@/lib/labels";
import { absenceType, yellowWarnings } from "@/lib/status";
import { PhotoCredit } from "@/components/brand";
import { FavoriteButton } from "@/components/favorites";
import { MilanCrest } from "@/components/milan-crest";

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
    const t = absenceType(p.absence);
    const why = t.key === "suspension" ? "징계" : injuryKo(p.absence.reason);
    return { text: `${why} · ${until}`, color: t.stamp === "red" ? "text-stamp-red" : t.stamp === "amber" ? "text-stamp-amber" : "text-paper-ink" };
  }
  const w = yellowWarnings(p.statsByComp)[0];
  if (w) return { text: `${COMPETITION[w.code] ?? w.code} 경고 ${w.yellows}장 · 다음 경고 시 결장`, color: "text-stamp-amber" };
  return { text: "출전 가능", color: "text-stamp-green" };
}

const GROUPS = [
  { key: "GK", it: "PORTIERI", ko: "골키퍼" },
  { key: "DF", it: "DIFENSORI", ko: "수비수" },
  { key: "MF", it: "CENTROCAMPISTI", ko: "미드필더" },
  { key: "FW", it: "ATTACCANTI", ko: "공격수" },
] as const;

/** 1군 전체를 포지션별 앨범 페이지로. 같은 포지션 안에서는 등번호 순 */
export function SquadAlbum({ squad, season }: { squad: SquadPlayer[]; season: number }) {
  let n = 0;
  const groups = GROUPS.map((g) => ({
    ...g,
    players: squad.filter((p) => (p.position_group ?? "FW") === g.key)
      .sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999)),
  })).filter((g) => g.players.length);
  return (
    <div className="flex flex-col gap-9">
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`rosa-${g.key}`} className="flex flex-col gap-4">
          <h3 id={`rosa-${g.key}`} className="flex items-baseline gap-2.5 border-b border-line pb-2">
            <span className="font-display text-[26px] leading-none">{g.it}</span>
            <span className="font-label text-[17px] font-semibold text-muted">{g.ko} {g.players.length}명</span>
          </h3>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] sm:gap-5">
            {g.players.map((p) => <StickerCard key={p.id} p={p} index={n++} season={season} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

export function StickerCard({ p, index, season }: { p: SquadPlayer; index: number; season: number }) {
  const st = status(p);
  const all = p.total, sa = p.statsByComp.SA;
  const keys: [string, keyof SeasonStats][] = p.position_group === "GK"
    ? [["출장", "appearances"], ["분", "minutes"], ["경고", "yellow_cards"]]
    : [["골", "goals"], ["도움", "assists"], ["분", "minutes"]];
  const fmt = (s: SeasonStats | null | undefined, k: keyof SeasonStats) => (s ? num(s[k]) : all ? "0" : "—");
  return (
    <div className="relative flex min-w-0 flex-col rounded-xl bg-cream p-2 text-paper-ink transition-transform hover:-translate-y-1 sm:p-2.5"
      style={{ transform: `rotate(${TILTS[index % TILTS.length]}deg)` }}>
    <FavoriteButton id={p.id} name={p.name_ko ?? p.name} className="absolute left-[62px] top-[13px] z-10 sm:left-[72px] sm:top-[15px]" />
    <Link href={`/players/${p.id}`} className="group flex flex-col">
      <div className="relative h-[200px] overflow-hidden rounded-md bg-red sm:h-[270px]">
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[34%] bg-black" />
        <div aria-hidden className="absolute inset-0" style={{ background: "radial-gradient(circle at 50% 38%, rgba(255,255,255,0.22), rgba(255,255,255,0) 58%)" }} />
        <span className="tabular absolute left-2 top-2 rounded-[3px] bg-cream px-[7px] py-0.5 text-xs font-bold sm:left-2.5 sm:top-2.5 sm:text-[13px]">N. {String(index + 1).padStart(2, "0")}</span>
        <MilanCrest size={26} backing className="absolute right-2 top-2 sm:right-2.5 sm:top-2.5" />
        <div aria-hidden={!p.photo} className={`absolute bottom-0 left-1/2 flex h-[140px] w-[110px] -translate-x-1/2 items-center justify-center overflow-hidden rounded-t-[55px] font-display text-4xl text-white/90 sm:h-[190px] sm:w-[150px] sm:rounded-t-[75px] sm:text-5xl ${p.photo ? "border-2 border-b-0 border-cream" : "border-[1.5px] border-b-0 border-dashed border-white/85"}`}>
          {p.photo
            ? <Image src={p.photo.url} alt={`${p.name_ko ?? p.name} 사진`} fill sizes="(max-width: 640px) 110px, 150px" className="object-cover object-top" />
            : initials(p.name)}
        </div>
        {p.absence && (
          (() => {
            const t = absenceType(p.absence);
            const c = t.stamp === "red" ? "border-stamp-red text-stamp-red" : t.stamp === "amber" ? "border-stamp-amber text-stamp-amber" : "border-paper-ink text-paper-ink";
            return (
              <span className={`absolute -right-1.5 top-[46px] rotate-[8deg] border-2 bg-white px-2 py-1 font-han text-xs sm:top-[54px] sm:px-3 sm:py-[5px] sm:text-sm ${c}`}>
                {t.label}
              </span>
            );
          })()
        )}
        <div className="absolute -left-1.5 -right-1.5 bottom-3 flex -rotate-3 items-baseline justify-between gap-2 bg-cream px-3 pb-1 pt-1 sm:bottom-4 sm:px-4 sm:pb-[5px] sm:pt-1.5">
          <span className="truncate font-display text-xl leading-[1.05] group-hover:text-red sm:text-[26px]">{cardName(p)}</span>
          <span className="font-display text-xl leading-[1.05] text-red sm:text-[26px]">{p.shirt_number ?? ""}</span>
        </div>
      </div>
      <div className="flex justify-between gap-1 px-1 pb-2 pt-2 font-label text-[13px] font-semibold text-[#444] sm:pt-2.5 sm:text-[15px]">
        <span>{p.position ? POSITION_ABBR[p.position] ?? p.position : "—"}{p.age != null ? ` · ${p.age}세` : ""}</span>
        <span className="hidden sm:inline">Stagione {season}-{String(season + 1).slice(2)} · 이번 시즌</span>
      </div>
      <div className="grid grid-cols-3 border-y-[1.5px] border-paper-ink text-center font-label">
        {keys.map(([label, k], i) => (
          <div key={label} className={`py-1.5 ${i === 1 ? "border-x border-[#cfcfcf]" : ""}`}>
            <p className="text-xs text-[#555]">{label}</p>
            <p className="text-xl font-bold sm:text-2xl"><Scoped sa={fmt(sa, k)} all={fmt(all, k)} /></p>
          </div>
        ))}
      </div>
      <p className={`mx-1 mb-0.5 mt-2 text-[11px] font-bold leading-snug sm:text-xs ${st.color}`}>{st.text}</p>
    </Link>
    {p.photo && <PhotoCredit photo={p.photo} className="mx-1 mt-1 text-[10px] text-[#777]" />}
    </div>
  );
}
