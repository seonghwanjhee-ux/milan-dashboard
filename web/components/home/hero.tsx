import Image from "next/image";
import type { Background, Match, Team } from "@/lib/data";
import { MILAN_FD_ID } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { COMPETITION, COMPETITION_IT, STAGE, STAGE_IT } from "@/lib/labels";
import { TeamCrest } from "@/components/brand";

function headline(m: Match): string {
  const comp = COMPETITION_IT[m.competition_code] ?? m.competition_name;
  if (m.competition_code === "SA" && m.matchday) return `Giornata ${m.matchday} · ${comp}`;
  return m.stage ? `${comp} · ${STAGE_IT[m.stage] ?? m.stage}` : comp;
}

function intro(m: Match, missing: number, form: string): string {
  const where = m.is_home ? "산 시로에서" : "원정에서";
  const round = m.matchday ? `${COMPETITION[m.competition_code] ?? m.competition_name} ${m.matchday}라운드` :
    `${COMPETITION[m.competition_code] ?? m.competition_name} ${m.stage ? STAGE[m.stage] ?? m.stage : ""}`.trim();
  return `상대는 ${m.opponent_name}, ${where} 치르는 ${round}예요. 결장 예정 ${missing}명${form ? `, 최근 5경기 ${form}` : ""}. 경기 전에 알아야 할 것만 모았어요.`;
}

/** 오늘(OGGI): 큰 제목 + 다음 경기 티켓. 오른쪽에 빨강·검정 세로 줄무늬 */
export function Hero({ next, missing, recent, daysToNext, teams, background }: {
  next: Match | null; missing: number; recent: Match[]; daysToNext: number | null;
  teams: Record<number, Team>; background: Background | null;
}) {
  const milan = teams[MILAN_FD_ID];
  const opponent = next?.opponent_fd_id ? teams[next.opponent_fd_id] : null;
  const crest = (t: Team | null | undefined, name?: string) => <TeamCrest team={t} name={name} size={56} slot={{ w: 56, h: 68, tone: "paper" }} />;
  const count = (r: "W" | "D" | "L") => recent.filter((m) => m.result === r).length;
  const form = recent.length ? [["승", count("W")], ["무", count("D")], ["패", count("L")]].filter(([, n]) => n).map(([k, n]) => `${n}${k}`).join(" ") : "";
  return (
    <section id="oggi" className="relative overflow-hidden border-b border-line">
      {background && (
        <>
          {/* 산 시로 사진이 알아보이게: 사진은 진하게, 글자가 있는 왼쪽(모바일은 위·아래)만 어둡게 */}
          <Image src={background.url} alt="" fill priority sizes="100vw" className="object-cover object-[50%_55%] opacity-80" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/55 to-black/85 md:bg-gradient-to-r md:from-black/95 md:via-black/60 md:to-black/5" />
        </>
      )}
      {/* 빨강·검정 줄무늬: 배경 사진이 있으면 반투명으로 겹쳐 사진이 비치게 */}
      <div aria-hidden className={`absolute inset-y-0 right-0 hidden w-[46%] md:block ${background ? "opacity-40" : ""}`}
        style={{ background: "repeating-linear-gradient(90deg, var(--red) 0 64px, var(--surface) 64px 128px)", clipPath: "polygon(14% 0, 100% 0, 100% 100%, 0 100%)" }} />
      <div className="relative mx-auto flex max-w-[1240px] flex-wrap items-center gap-10 px-4 pb-16 pt-14 sm:px-6">
        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-[18px]">
          <p className="font-label text-xl font-semibold text-red-ink">{next ? headline(next) : "Stagione"}</p>
          <h1 className="font-display text-[clamp(56px,8vw,104px)] leading-[0.95]">FORZA<br />MILAN</h1>
          <p className="max-w-[460px] text-[17px] leading-relaxed text-ink-2">
            {next ? intro(next, missing, form) : "예정된 경기가 없어요. 시즌 기록과 뉴스를 둘러보세요."}
          </p>
        </div>

        {next && (
          <div className="flex w-full flex-[0_1_440px] overflow-hidden rounded-[10px] bg-paper text-paper-ink">
            <div className="flex min-w-0 flex-1 flex-col gap-3.5 px-6 py-[22px]">
              <div className="flex justify-between font-label text-[15px] font-semibold text-paper-muted">
                <span>BIGLIETTO · 다음 경기</span><span>{next.is_home ? "Curva Sud" : "Trasferta"}</span>
              </div>
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-col items-center gap-1.5">
                  {crest(next.is_home ? milan : opponent, next.is_home ? undefined : next.opponent_name)}
                  <span className="truncate font-bold">{next.is_home ? "밀란" : next.opponent_name}</span>
                </div>
                <span className="font-display text-3xl text-red">VS</span>
                <div className="flex min-w-0 flex-col items-center gap-1.5">
                  {crest(next.is_home ? opponent : milan, next.is_home ? next.opponent_name : undefined)}
                  <span className="truncate font-bold">{next.is_home ? next.opponent_name : "밀란"}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[13px]">
                <div><p className="text-paper-muted">일시</p><p className="tabular mt-0.5 text-[15px] font-bold">{kstDateTime(next.kickoff_at, next.kickoff_time_tbd).replace(/\s*\([^)]*\)/, "")}</p></div>
                <div><p className="text-paper-muted">장소</p><p className="mt-0.5 font-bold">{next.is_home ? "San Siro" : "원정"}</p></div>
                <div><p className="text-paper-muted">결장</p><p className="mt-0.5 font-bold text-stamp-red">{missing}명</p></div>
              </div>
            </div>
            <div aria-hidden className="my-3.5 w-0 border-l-2 border-dashed border-[#cfcfcf]" />
            <div className="flex w-[92px] flex-none flex-col items-center justify-center gap-1 bg-red py-[22px] text-white">
              <span className="font-display text-[40px] leading-none">{daysToNext == null ? "-" : daysToNext <= 0 ? "D-DAY" : `D-${daysToNext}`}</span>
              <span className="font-label text-[13px] font-semibold">Settore 1899</span>
            </div>
          </div>
        )}
      </div>
      {background && (
        <p className="absolute bottom-1.5 right-3 z-10 max-w-[70%] truncate text-[10px] text-white/60">
          사진: <a href={background.original_url} target="_blank" rel="noreferrer" className="hover:underline">{background.author ?? "작가 미상"}</a>
          {" / "}{background.license_url ? <a href={background.license_url} target="_blank" rel="noreferrer" className="hover:underline">{background.license}</a> : background.license}
        </p>
      )}
    </section>
  );
}

/** 응원 구호가 흐르는 빨간 띠 (움직임 줄이기 설정이면 멈춤) */
export function Coro() {
  const words = ["ROSSONERI", "IL DIAVOLO", "SAN SIRO", "DAL 1899"];
  const run = words.flatMap((w) => [w, "●"]);
  return (
    <div aria-hidden className="overflow-hidden border-b border-line bg-red">
      <div className="coro flex w-max whitespace-nowrap py-2.5 font-display text-[22px]">
        {[...run, ...run].map((w, i) => (
          <span key={i} className={`px-7 ${w === "●" ? "text-black" : ""}`}>{w}</span>
        ))}
      </div>
    </div>
  );
}
