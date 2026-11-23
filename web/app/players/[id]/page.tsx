import { cacheLife } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPlayer, getSeason, getSquadIds, type PlayerDetail } from "@/lib/data";
import { age, euro, num, plainDate } from "@/lib/format";
import { injuryKo, POSITION, POSITION_GROUP } from "@/lib/labels";
import { MarketValueChart } from "@/components/charts/market-value-chart";
import { PlayerAvatar } from "@/components/brand";
import { Badge, Card, Empty } from "@/components/ui";

export async function generateStaticParams() {
  return (await getSquadIds()).map((id) => ({ id: String(id) }));
}

export default function PlayerPage(props: PageProps<"/players/[id]">) {
  return (
    <Suspense fallback={<p className="py-20 text-center text-sm text-muted">불러오는 중…</p>}>
      <PlayerContent params={props.params} />
    </Suspense>
  );
}

async function PlayerContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!Number.isInteger(playerId)) notFound();
  const [player, season] = await Promise.all([getPlayer(playerId), getSeason()]);
  if (!player) notFound();
  return <PlayerView player={player} season={season} />;
}

async function PlayerView({ player: p, season }: { player: PlayerDetail; season: number }) {
  "use cache";
  cacheLife("minutes");
  const playerAge = age(p.birth_date, new Date());
  const stats = p.player_season_stats.find((s) => s.season === season && s.competition_code === "SA");
  const xg = p.player_season_xg.find((s) => s.season === season && s.competition_code === "SA");
  const current = p.absences.find((a) => a.is_current);
  const injuries = p.absences.filter((a) => a.kind === "injury");
  const tmId = p.player_source_ids.find((s) => s.source === "transfermarkt")?.source_player_id;
  const latestValue = p.market_values.at(-1);

  return (
    <div className="flex flex-col gap-5">
      <Link href="/players" className="text-sm text-muted hover:text-ink">← 선수 목록</Link>

      <section className="flex flex-col gap-4 rounded-xl bg-black p-5 text-white sm:flex-row sm:items-center">
        <PlayerAvatar name={p.name} size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-white/60">
            <span className="tabular">{p.shirt_number ?? "-"}</span> · {p.position ? POSITION[p.position] ?? p.position : "—"}
            {!p.in_squad && " · 1군 아님"}
          </p>
          <h1 className="text-2xl font-bold tracking-tight">{p.name_ko ?? p.name}</h1>
          {p.name_ko && <p className="text-sm text-white/60">{p.name}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {current ? (
            <Badge tone="bad">{current.kind === "suspension" ? "징계" : "부상"} · {current.until_on ? `${plainDate(current.until_on, false)} 복귀 예정` : "복귀일 미정"}</Badge>
          ) : <Badge tone="good">출전 가능</Badge>}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card title="기본 정보">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {[
              ["나이", playerAge != null ? `${playerAge}세 (${plainDate(p.birth_date)})` : "—"],
              ["국적", p.nationality ?? "—"],
              ["포지션", p.position_group ? POSITION_GROUP[p.position_group] : "—"],
              ["키 · 주발", `${p.height_cm ? `${p.height_cm}cm` : "—"} · ${p.foot === "left" ? "왼발" : p.foot === "right" ? "오른발" : p.foot === "both" ? "양발" : "—"}`],
              ["입단", plainDate(p.joined_on)],
              ["계약 만료", plainDate(p.contract_until)],
              ["시장가치", latestValue ? `${euro(latestValue.value_eur)} (${plainDate(latestValue.valued_on)})` : "—"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="tabular mt-0.5 font-medium">{v}</dd>
              </div>
            ))}
            <div>
              <dt className="text-xs text-muted">연봉 <span className="text-[10px]">(추정치)</span></dt>
              <dd className="mt-0.5 text-sm">
                {p.salaries[0] ? (
                  <span className="tabular font-medium" title={`${p.salaries[0].source_name}${p.salaries[0].note ? ` · ${p.salaries[0].note}` : ""}`}>
                    {euro(p.salaries[0].gross_annual_eur ?? p.salaries[0].net_annual_eur)} <span className="text-xs text-muted">{p.salaries[0].gross_annual_eur ? "세전" : "세후"} · {p.salaries[0].source_name}</span>
                  </span>
                ) : <span className="text-muted">입력 전</span>}
              </dd>
            </div>
          </dl>
        </Card>

        <Card title={`시즌 기록 · 세리에A ${season}-${String(season + 1).slice(2)}`}>
          {stats ? (
            <dl className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {[
                ["출장", num(stats.appearances)], ["출전시간", `${num(stats.minutes)}′`], ["골", num(stats.goals)], ["도움", num(stats.assists)],
                ["경고", num(stats.yellow_cards)], ["퇴장", num(stats.red_cards + stats.second_yellow_cards)],
                ["xG", xg?.xg != null ? num(xg.xg, 2) : "—"], ["xA", xg?.xa != null ? num(xg.xa, 2) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-surface-2 px-3 py-2.5">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="tabular mt-0.5 text-lg font-bold">{v}</dd>
                </div>
              ))}
            </dl>
          ) : <Empty title="이번 시즌 세리에A 기록이 없습니다" />}
          {!xg && stats && <p className="mt-3 text-xs text-muted">xG·xA는 Understat 복구 후 표시됩니다.</p>}
        </Card>
      </div>

      <Card title="시장가치 추이" action={<span className="text-xs text-muted">Transfermarkt</span>}>
        {p.market_values.length ? <MarketValueChart points={p.market_values} /> : <Empty title="시장가치 기록이 없습니다" />}
      </Card>

      <Card title="경기별 기록">
        {p.player_match_stats.length ? null : (
          <Empty title="준비 중">경기별 출전 기록은 다음 수집 단계에서 붙입니다.</Empty>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="부상 이력" action={<span className="text-xs text-muted">{injuries.length}건</span>}>
          {injuries.length === 0 ? <Empty title="기록된 부상이 없습니다" /> : (
            <div className="-mx-4 max-h-96 overflow-auto sm:mx-0">
              <table className="w-full min-w-[420px] text-sm">
                <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-3 py-2 font-medium">부상</th><th className="px-3 py-2 font-medium">기간</th><th className="px-3 py-2 text-right font-medium">결장</th>
                </tr></thead>
                <tbody>
                  {injuries.map((a) => (
                    <tr key={a.started_on} className="border-b border-line last:border-0">
                      <td className="px-3 py-2">{injuryKo(a.reason)}{a.is_current && <Badge tone="bad" className="ml-1.5">현재</Badge>}</td>
                      <td className="tabular px-3 py-2 text-xs text-muted">{plainDate(a.started_on)} ~ {a.until_on ? plainDate(a.until_on) : "미정"}</td>
                      <td className="tabular px-3 py-2 text-right">{a.games_missed ? `${a.games_missed}경기` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="이적 이력">
          {p.transfers.length === 0 ? <Empty title="기록된 이적이 없습니다" /> : (
            <ol className="space-y-2.5 text-sm">
              {p.transfers.map((t, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3 border-b border-line pb-2.5 last:border-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="tabular mr-2 text-xs text-muted">{t.transfer_date ? plainDate(t.transfer_date) : t.season_label}</span>
                    {t.from_club ?? "?"} → <span className="font-medium">{t.to_club ?? "?"}</span>
                  </span>
                  <span className="tabular shrink-0 text-xs text-muted">{t.fee_eur ? euro(t.fee_eur) : feeKo(t.fee_text)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {tmId && (
        <p className="text-xs text-muted">
          출처: <a className="underline-offset-2 hover:underline" href={`https://www.transfermarkt.com/-/profil/spieler/${tmId}`} target="_blank" rel="noreferrer">Transfermarkt</a>
        </p>
      )}
    </div>
  );
}

function feeKo(fee: string | null): string {
  if (!fee) return "—";
  const f = fee.toLowerCase();
  if (f.includes("free")) return "자유 이적";
  if (f.includes("end of loan")) return "임대 복귀";
  if (f.includes("loan")) return "임대";
  return fee;
}
