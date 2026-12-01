import { absenceType } from "@/lib/status";
import Link from "next/link";
import type { Absence, SquadPlayer } from "@/lib/data";
import { euro, plainDate } from "@/lib/format";
import { injuryKo, POSITION_GROUP } from "@/lib/labels";
import { PlayerAvatar } from "@/components/brand";
import { Badge, Card, Empty } from "@/components/ui";

type CurrentAbsence = Absence & { player: { id: number; name: string; name_ko: string | null; position_group: string | null } };

type AbsenceRow = CurrentAbsence;

/** 부상·결장: 다음 경기에 못 뛰는 선수(홈 히어로 숫자와 같은 기준) + 그 전에 복귀할 것으로 보이는 선수 */
export function AbsenceList({ out, back, opponent }: { out: AbsenceRow[]; back: AbsenceRow[]; opponent: string | null }) {
  const label = opponent ? `${opponent}전 결장 ${out.length}명` : `${out.length}명`;
  return (
    <Card title="부상·결장" action={<span className="text-xs text-muted">{label}</span>} className="h-full">
      {out.length === 0 && back.length === 0 ? (
        <Empty title="현재 결장자가 없습니다" />
      ) : (
        <div className="flex flex-col gap-4">
          {out.length > 0 ? <AbsenceRows rows={out} /> : <p className="text-sm text-muted">다음 경기에 빠지는 선수는 없어요.</p>}
          {back.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-muted">다음 경기 전 복귀 예상 · {back.length}명</p>
              <AbsenceRows rows={back} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function AbsenceRows({ rows }: { rows: AbsenceRow[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((a) => (
        <li key={`${a.player.id}-${a.started_on}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
          <PlayerAvatar name={a.player.name} size={30} />
          <div className="min-w-0 flex-1">
            <Link href={`/players/${a.player.id}`} className="block truncate text-sm font-medium hover:text-red-ink">
              {a.player.name_ko ?? a.player.name}
            </Link>
            <p className="truncate text-xs text-muted">
              {a.player.position_group ? `${POSITION_GROUP[a.player.position_group]} · ` : ""}{injuryKo(a.reason)}
            </p>
          </div>
          <div className="text-right">
            {(() => { const t = absenceType(a); return <Badge tone={t.tone}>{t.label}</Badge>; })()}
            <p className="tabular mt-1 text-xs text-muted">{a.until_on ? `${plainDate(a.until_on, false)} 복귀 예상` : "복귀일 미정"}</p>
            {a.source === "news" && (
              <p className="text-[11px] text-faint">
                {a.source_url ? <a href={a.source_url} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">뉴스 기준 ↗</a> : "뉴스 기준"}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ContractTimeline({ players }: { players: SquadPlayer[] }) {
  const byYear = new Map<string, SquadPlayer[]>();
  for (const p of players) {
    const y = p.contract_until?.slice(0, 4) ?? "미정";
    byYear.set(y, [...(byYear.get(y) ?? []), p]);
  }
  const years = [...byYear.keys()].sort();
  const thisYear = years[0];
  return (
    <Card title="계약 만료 타임라인" className="h-full">
      <ol className="relative space-y-4 border-l-2 border-line pl-5">
        {years.map((y) => {
          const list = byYear.get(y)!.sort((a, b) => (b.market_value_eur ?? 0) - (a.market_value_eur ?? 0));
          return (
            <li key={y} className="relative">
              <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-surface ${y === thisYear ? "bg-red" : "bg-line-2"}`} />
              <p className="tabular text-sm font-bold">
                {y}년 <span className="font-normal text-muted">· {list.length}명</span>
                {y === thisYear && <Badge tone="bad" className="ml-2">가장 빠른 만료</Badge>}
              </p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {list.map((p) => (
                  <li key={p.id}>
                    <Link href={`/players/${p.id}`} title={`${plainDate(p.contract_until)} 만료 · ${euro(p.market_value_eur)}`}
                      className="inline-block rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs hover:border-red">
                      {p.name_ko ?? p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
