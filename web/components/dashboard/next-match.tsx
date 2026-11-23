import type { Match } from "@/lib/data";
import { kstDateTime } from "@/lib/format";
import { COMPETITION, STAGE } from "@/lib/labels";
import { Badge, Card, Empty, ResultBadge } from "@/components/ui";

export function roundLabel(m: Pick<Match, "matchday" | "stage">): string {
  if (m.matchday) return `${m.matchday}라운드`;
  return m.stage ? STAGE[m.stage] ?? m.stage : "";
}

export function NextMatchCard({ next, recent, missingCount }: { next: Match | null; recent: Match[]; missingCount: number }) {
  return (
    <Card title="다음 경기" className="h-full">
      {next ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="dark">{COMPETITION[next.competition_code] ?? next.competition_name}</Badge>
            <span className="text-sm text-muted">{roundLabel(next)}</span>
            <Badge tone={next.is_home ? "info" : "neutral"}>{next.is_home ? "홈" : "원정"}</Badge>
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight sm:text-3xl">
              {next.is_home ? <>밀란 <span className="text-muted">vs</span> {next.opponent_name}</> : <>{next.opponent_name} <span className="text-muted">vs</span> 밀란</>}
            </p>
            <p className="tabular mt-1 text-base text-red-ink">{kstDateTime(next.kickoff_at, next.kickoff_time_tbd)}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-xs text-muted">결장 예정</dt>
              <dd className="mt-1 font-semibold">{missingCount}명</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">최근 5경기</dt>
              <dd className="mt-1 flex gap-1">
                {recent.length ? recent.map((m) => (
                  <span key={m.id} title={`${COMPETITION[m.competition_code] ?? ""} ${m.opponent_name} ${m.milan_goals}:${m.opponent_goals}`}>
                    <ResultBadge result={m.result} />
                  </span>
                )) : "—"}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <Empty title="예정된 경기가 없습니다" />
      )}
    </Card>
  );
}
