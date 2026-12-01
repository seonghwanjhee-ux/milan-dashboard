import Link from "next/link";
import type { MatchEvent, MatchPlayerRow } from "@/lib/data";

/** 1분 단위 비교값 (45+2 → 45.02): 같은 분이면 추가시간이 뒤 */
const at = (minute: number, stoppage: number | null) => minute + (stoppage ?? 0) / 100;
export const minuteLabel = (e: { minute: number; stoppage: number | null }) => `${e.minute}${e.stoppage ? `+${e.stoppage}` : ""}′`;
const isGoal = (e: MatchEvent) => e.kind === "goal" || e.kind === "penalty_goal" || e.kind === "own_goal";

const name = (r: MatchPlayerRow) => r.player?.name_ko ?? r.player?.name ?? String(r.player_id);

type Item =
  | { type: "event"; t: number; e: MatchEvent; score?: [number, number] }
  | { type: "sub"; t: number; minute: number; on: MatchPlayerRow[]; off: MatchPlayerRow[] };

/**
 * 득점 타임라인: 득점(시간·득점자, 그때 스코어)·카드·밀란 교체를 시간순으로.
 * 밀란은 왼쪽, 상대는 오른쪽. 상대 교체는 소스에 없어서 빠진다.
 */
export function Timeline({ events, players, opponent }: { events: MatchEvent[]; players: MatchPlayerRow[]; opponent: string }) {
  let mg = 0, og = 0;
  const items: Item[] = events.map((e) => {
    if (!isGoal(e)) return { type: "event", t: at(e.minute, e.stoppage), e };
    if (e.side === "milan") mg++; else og++;
    return { type: "event", t: at(e.minute, e.stoppage), e, score: [mg, og] };
  });
  // 밀란 교체: 같은 분의 들어간 선수·나간 선수를 묶는다 (Transfermarkt는 하프타임 교체를 46분으로 적음)
  const subMinutes = new Set(players.filter((r) => r.participation === "played" && !r.started && r.sub_on_minute).map((r) => r.sub_on_minute!));
  for (const minute of subMinutes) {
    items.push({
      // 같은 분 골보다 앞에 두되, 하프타임 교체(46분)는 '후반' 구분선 아래로
      type: "sub", t: minute === 46 ? 46 : minute - 0.001, minute,
      on: players.filter((r) => !r.started && r.sub_on_minute === minute),
      off: players.filter((r) => r.sub_off_minute === minute),
    });
  }
  items.sort((a, b) => a.t - b.t);
  if (items.length === 0) return <p className="text-sm text-muted">이 경기 득점·교체 기록이 아직 없어요.</p>;
  const half = items.findIndex((i) => i.t >= 46);

  return (
    <div>
      <div className="mb-2 grid grid-cols-[1fr_3.5rem_1fr] text-xs font-semibold text-muted">
        <span>밀란</span><span className="text-center">시간</span><span className="text-right">{opponent}</span>
      </div>
      <ol className="flex flex-col">
        {items.map((it, i) => {
          const milan = it.type === "sub" || it.e.side === "milan";
          const minute = it.type === "sub" ? `${it.minute}′` : minuteLabel(it.e);
          return (
            <li key={i}>
              {i === half && <p className="my-1.5 border-t border-dashed border-line-2 pt-1 text-center text-[11px] text-faint">후반</p>}
              <div className="grid grid-cols-[1fr_3.5rem_1fr] items-center gap-1 py-1.5 text-sm">
                <div className="min-w-0">{milan && <Body it={it} />}</div>
                <span className="tabular text-center text-xs font-semibold text-muted">{minute}</span>
                <div className="min-w-0 text-right">{!milan && <Body it={it} right />}</div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-faint">골 옆 숫자는 그 시점 스코어(밀란:상대) · 상대 팀 교체는 데이터가 없어 빠져 있어요.</p>
    </div>
  );
}

function Body({ it, right = false }: { it: Item; right?: boolean }) {
  if (it.type === "sub") {
    return (
      <span className="flex flex-col text-xs leading-snug">
        {it.on.map((r) => <span key={r.player_id} className="truncate text-good">▲ {name(r)}</span>)}
        {it.off.map((r) => <span key={r.player_id} className="truncate text-muted">▼ {name(r)}</span>)}
      </span>
    );
  }
  const e = it.e;
  const who = e.player_id ? <Link href={`/players/${e.player_id}`} className="hover:text-red-ink">{e.player_name}</Link> : e.player_name;
  if (isGoal(e)) {
    const tag = e.kind === "penalty_goal" ? " (PK)" : e.kind === "own_goal" ? " (자책골)" : "";
    return (
      <span className={`flex items-center gap-1.5 font-bold ${right ? "justify-end" : ""}`}>
        <span aria-hidden>⚽</span>
        <span className="truncate">{who}{tag}</span>
        {it.score && <span className="tabular shrink-0 rounded bg-surface-2 px-1.5 text-xs">{it.score[0]}:{it.score[1]}</span>}
      </span>
    );
  }
  const color = e.kind === "yellow" ? "bg-[#f2c200]" : "bg-red";
  const label = e.kind === "yellow" ? "경고" : e.kind === "second_yellow" ? "경고 누적 퇴장" : "퇴장";
  return (
    <span className={`flex items-center gap-1.5 text-muted ${right ? "justify-end" : ""}`}>
      <span aria-hidden className={`inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] ${color}`} />
      <span className="truncate">{who}</span><span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * 교체 효과: 교체로 들어간 밀란 선수가 뛴 동안의 득점·실점.
 * 같은 분에 난 골은 교체 뒤로 본다 (교체가 경기 중단 때 이뤄지므로). 퇴장 등으로 나간 경우는 나간 분까지.
 */
export function SubImpact({ events, players }: { events: MatchEvent[]; players: MatchPlayerRow[] }) {
  const subs = players.filter((r) => r.participation === "played" && !r.started && r.sub_on_minute != null)
    .sort((a, b) => a.sub_on_minute! - b.sub_on_minute!);
  if (subs.length === 0) return <p className="text-sm text-muted">교체 기록이 아직 없어요.</p>;
  const goals = events.filter(isGoal);
  return (
    <ul className="flex flex-col divide-y divide-line">
      {subs.map((r) => {
        const from = r.sub_on_minute!;
        const during = goals.filter((g) => g.minute >= from && (r.sub_off_minute == null || g.minute < r.sub_off_minute));
        const gf = during.filter((g) => g.side === "milan").length, ga = during.length - gf;
        const diff = gf - ga;
        return (
          <li key={r.player_id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0">
              <Link href={`/players/${r.player_id}`} className="font-medium hover:text-red-ink">{name(r)}</Link>
              <span className="ml-1.5 text-xs text-muted">{from === 46 ? "후반 시작" : `${from}′`} 투입 · {r.minutes ?? 0}분</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="tabular text-xs text-muted">{gf}득 {ga}실</span>
              <span className={`tabular w-9 rounded text-center text-sm font-bold ${diff > 0 ? "bg-good-soft text-good" : diff < 0 ? "bg-red-soft text-red-ink" : "bg-surface-2 text-muted"}`}>
                {diff > 0 ? `+${diff}` : diff}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** 선수별 득점 시간·카드 시간 (선수 기록표 옆에 작게) */
export function eventMinutes(events: MatchEvent[], playerId: number, kinds: MatchEvent["kind"][]): string {
  return events.filter((e) => e.player_id === playerId && kinds.includes(e.kind) && !(e.kind === "own_goal"))
    .map(minuteLabel).join(", ");
}
