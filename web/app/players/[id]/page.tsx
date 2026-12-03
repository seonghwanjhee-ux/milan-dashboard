import { cacheLife } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getFx, getMatches, getMediaRatings, getPlayer, getSeason, getSeasonEvents, getSeasonPlayerMatches, getSquadIds, sumStats, type Fx, type PlayerDetail } from "@/lib/data";
import { PlayerMetricsCard } from "@/components/metrics/player";
import { CommentBadge } from "@/components/community/comment-badge";
import { PlayerFanRatings } from "@/components/community/ratings";
import { PlayerMediaRatings } from "@/components/match/media-ratings";
import { ThreadView } from "@/components/community/thread";
import { COMP_COLOR, sortComps } from "@/lib/competitions";
import { age, euro, krwEok, num, plainDate, weeklyGbp } from "@/lib/format";
import { COMPETITION, injuryKo, POSITION, POSITION_ABBR, POSITION_GROUP } from "@/lib/labels";
import { absenceType, yellowWarnings } from "@/lib/status";
import { CompSplitBar } from "@/components/charts/comp-split-bar";
import { MarketValueChart } from "@/components/charts/market-value-chart";
import { MatchLog } from "@/components/charts/match-log";
import Image from "next/image";
import { PhotoCredit } from "@/components/brand";
import { FavoriteButton } from "@/components/favorites";
import { MilanCrest } from "@/components/milan-crest";
import { Badge, Card, Container, Empty, Stamp } from "@/components/ui";

export async function generateStaticParams() {
  return (await getSquadIds()).map((id) => ({ id: String(id) }));
}

export default function PlayerPage(props: PageProps<"/players/[id]">) {
  return (
    <Suspense fallback={<p className="py-24 text-center font-label text-lg text-muted">불러오는 중…</p>}>
      <PlayerContent params={props.params} />
    </Suspense>
  );
}

async function PlayerContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!Number.isInteger(playerId)) notFound();
  const [player, season, fx] = await Promise.all([getPlayer(playerId), getSeason(), getFx()]);
  if (!player) notFound();
  return <PlayerView player={player} season={season} fx={fx} />;
}

async function PlayerView({ player: p, season, fx }: { player: PlayerDetail; season: number; fx: Fx }) {
  "use cache";
  cacheLife("minutes");
  const playerAge = age(p.birth_date, new Date());
  const seasonStats = p.player_season_stats.filter((s) => s.season === season);
  const byComp = sortComps(seasonStats.map((s) => s.competition_code))
    .map((code) => seasonStats.find((s) => s.competition_code === code)!);
  const total = sumStats(seasonStats);
  const [matches, events, pms, media] = await Promise.all([getMatches(season), getSeasonEvents(season), getSeasonPlayerMatches(season), getMediaRatings(season)]);
  const xg = p.player_season_xg.find((s) => s.season === season && s.competition_code === "SA");
  const warnings = yellowWarnings(Object.fromEntries(seasonStats.map((s) => [s.competition_code, s])));
  const current = p.absences.find((a) => a.is_current);
  const injuries = p.absences.filter((a) => a.kind === "injury");
  const tmId = p.player_source_ids.find((s) => s.source === "transfermarkt")?.source_player_id;
  const latestValue = p.market_values.at(-1);

  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-8">
      <Link href="/players" className="font-label text-[15px] font-semibold text-muted hover:text-ink">← 스쿼드</Link>

      <section className="relative overflow-hidden rounded-xl bg-red text-white">
        <div aria-hidden className="absolute inset-y-0 right-0 hidden w-[44%] sm:block"
          style={{ background: "repeating-linear-gradient(90deg, var(--black) 0 48px, transparent 48px 96px)", clipPath: "polygon(18% 0, 100% 0, 100% 100%, 0 100%)", opacity: 0.85 }} />
        <div aria-hidden className="absolute inset-0" style={{ background: "radial-gradient(circle at 22% 40%, rgba(255,255,255,0.18), rgba(255,255,255,0) 55%)" }} />
        <FavoriteButton id={p.id} name={p.name_ko ?? p.name} className="absolute right-3 top-3 z-10" />
        <CommentBadge kind="player" targetKey={`player:${p.id}`} className="absolute right-14 top-3.5 z-10 border-white/40 bg-black/30 text-white" />
        <div className="relative flex flex-wrap items-end gap-x-6 gap-y-4 p-6 sm:p-8">
          {p.photo && (
            <div className="relative h-[150px] w-[120px] shrink-0 -rotate-2 overflow-hidden rounded-md border-4 border-cream bg-black shadow-lg sm:h-[180px] sm:w-[144px]">
              <Image src={p.photo.url} alt={`${p.name_ko ?? p.name} 사진`} fill priority sizes="144px" className="object-cover object-top" />
            </div>
          )}
          <span className="flex flex-col items-start">
            <span className="font-label text-sm font-semibold text-white/70">등번호</span>
            <span className="font-display text-[clamp(72px,12vw,128px)] leading-[0.85]">{p.shirt_number ?? "–"}</span>
          </span>
          <div className="min-w-0 flex-[1_1_260px]">
            <p className="font-label text-lg font-semibold text-white/80">
              {p.position ? `${POSITION_ABBR[p.position] ?? ""} · ${POSITION[p.position] ?? p.position}` : "—"}
              {playerAge != null && ` · ${playerAge}세`}
              {!p.in_squad && " · 1군 아님"}
            </p>
            <h1 className="mt-1 font-display text-[clamp(36px,6vw,64px)] leading-[0.95]">{p.name_ko ?? p.name}</h1>
            {p.name_ko && <p className="mt-1 font-label text-lg text-white/80">{p.name}</p>}
          </div>
          <div className="flex items-center gap-4">
            <span className="rounded-sm bg-cream px-1 py-1">
              {current ? (
                <Stamp color={absenceType(current).stamp} tilt={6}>{absenceType(current).label} · {current.until_on ? `${plainDate(current.until_on, false)} 복귀 예정` : "복귀일 미정"}</Stamp>
              ) : <Stamp color="green" tilt={-3}>출전 가능</Stamp>}
            </span>
            <MilanCrest size={44} backing />
          </div>
        </div>
      </section>
      {p.photo && <PhotoCredit photo={p.photo} className="-mt-3 text-xs text-muted" />}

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
                  <span className="tabular" title={p.salaries[0].note ?? undefined}>
                    <span className="font-medium">{euro(p.salaries[0].net_annual_eur)}</span> <span className="text-xs text-muted">세후</span>
                    {p.salaries[0].gross_annual_eur != null && <> · {euro(p.salaries[0].gross_annual_eur)} <span className="text-xs text-muted">세전</span></>}
                    {p.salaries[0].gross_annual_eur != null && fx.GBP && (
                      <span className="mt-1 block text-[13px]" title={`세전 연봉 × ${fx.GBP} ÷ 52주 (ECB ${fx.date ? plainDate(fx.date, false) : ""} 기준)`}>
                        PL식 주급 <b>{weeklyGbp(p.salaries[0].gross_annual_eur, fx.GBP)}</b>
                        {fx.KRW && <span className="text-xs text-muted"> · 세전 연 {krwEok(p.salaries[0].gross_annual_eur, fx.KRW)}</span>}
                      </span>
                    )}
                    <span className="block text-xs text-muted">
                      {p.salaries[0].source_url
                        ? <a href={p.salaries[0].source_url} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">{p.salaries[0].source_name} ↗</a>
                        : p.salaries[0].source_name} · 보너스 제외
                    </span>
                  </span>
                ) : <span className="text-muted">입력 전</span>}
              </dd>
            </div>
          </dl>
        </Card>

        <Card title={`시즌 기록 · ${season}-${String(season + 1).slice(2)}`} action={<span className="text-xs text-muted">위키백과 · 출전시간 Transfermarkt</span>}>
          {total ? (
            <div className="flex flex-col gap-4">
              <div>
                <p className="mb-1.5 text-xs text-muted">대회별 출전시간</p>
                <CompSplitBar variant="tall" parts={byComp.map((s) => ({ code: s.competition_code, value: s.minutes }))} />
              </div>
              <div className="-mx-4 overflow-x-auto sm:mx-0">
                <table className="tabular w-full min-w-[440px] text-sm">
                  <thead><tr className="border-b border-line text-right text-xs text-muted">
                    <th className="py-2 pl-3 text-left font-medium sm:pl-0">대회</th>
                    <th className="py-2 font-medium">출장</th><th className="py-2 font-medium">출전시간</th>
                    <th className="py-2 font-medium">골</th><th className="py-2 font-medium">도움</th>
                    <th className="py-2 font-medium">경고</th><th className="py-2 pr-3 font-medium sm:pr-0">퇴장</th>
                  </tr></thead>
                  <tbody>
                    {[...byComp.map((s) => ({ key: s.competition_code, s })), { key: "TOTAL", s: total }].map(({ key, s }) => (
                      <tr key={key} className={`border-b border-line text-right last:border-0 ${key === "TOTAL" ? "font-bold" : ""}`}>
                        <td className="py-2 pl-3 text-left sm:pl-0">
                          {key === "TOTAL" ? "총계" : (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-sm" style={{ background: COMP_COLOR[key] }} />
                              {COMPETITION[key] ?? key}
                            </span>
                          )}
                        </td>
                        <td className="py-2">{num(s.appearances)}</td>
                        <td className="py-2">{num(s.minutes)}′</td>
                        <td className="py-2">{num(s.goals)}</td>
                        <td className="py-2">{num(s.assists)}</td>
                        <td className="py-2">{num(s.yellow_cards)}</td>
                        <td className="py-2 pr-3 sm:pr-0">{num(s.red_cards + s.second_yellow_cards)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs leading-relaxed text-muted">
                세리에A xG {xg?.xg != null ? `${num(xg.xg, 2)} · xA ${num(xg.xa, 2)}` : "— (Understat 복구 후 표시)"}
                {warnings.length > 0 && (
                  <span className="mt-1 block text-warn">
                    누적경고 주의: {warnings.map((w) => `${COMPETITION[w.code] ?? w.code} 경고 ${w.yellows}장 (다음 경고 시 징계)`).join(", ")}
                  </span>
                )}
              </p>
            </div>
          ) : <Empty title="이번 시즌 기록이 없습니다" />}
        </Card>
      </div>

      <Card title="시장가치 추이" action={<span className="text-xs text-muted">Transfermarkt · 마지막 수집분</span>}>
        {p.market_values.length ? <MarketValueChart points={p.market_values} /> : <Empty title="시장가치 기록이 없습니다" />}
      </Card>

      <Card title="평점" action={<span className="text-xs text-muted">언론: 기사에서 자동 추출 · 팬: 경기 상세에서</span>}>
        <div className="flex flex-col gap-4">
          <div><p className="mb-1.5 text-xs font-semibold text-muted">언론 평점 (경기별 매체 평균)</p>
            <PlayerMediaRatings ratings={media.filter((r) => r.player_id === p.id)} matches={matches} /></div>
          <div><p className="mb-1.5 text-xs font-semibold text-muted">팬 평점</p><PlayerFanRatings playerId={p.id} /></div>
        </div>
      </Card>

      <PlayerMetricsCard player={{ id: p.id, name: p.name, name_ko: p.name_ko, total, statsByComp: Object.fromEntries(seasonStats.map((s) => [s.competition_code, s])) }}
        matches={matches} pms={pms} events={events}
      />

      <Card title={`경기별 기록 · ${season}-${String(season + 1).slice(2)}`} action={<span className="text-xs text-muted">Transfermarkt · 마지막 수집분까지</span>}>
        <MatchLog rows={p.player_match_stats} season={season} />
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
      <div id="talk" className="scroll-mt-24">
        <Card title="선수 이야기">
          <ThreadView kind="player" targetKey={`player:${p.id}`} title={`${p.name_ko ?? p.name} 이야기`} />
        </Card>
      </div>
    </Container>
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
