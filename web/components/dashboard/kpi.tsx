import type { MatchOverview, Standings } from "@/lib/data";
import { num, signed } from "@/lib/format";

function Kpi({ label, value, sub, subTone = "muted" }: {
  label: string; value: string; sub?: string; subTone?: "muted" | "good" | "bad";
}) {
  const color = subTone === "good" ? "text-good" : subTone === "bad" ? "text-red-ink" : "text-muted";
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-bold tracking-tight">{value}</p>
      {sub && <p className={`mt-0.5 text-xs ${color}`}>{sub}</p>}
    </div>
  );
}

export function KpiCards({ standings, overview }: { standings: Standings; overview: MatchOverview }) {
  const m = standings.milan;
  const change = standings.positionChange;
  const changeText = change == null ? "지난 라운드 비교 전" : change === 0 ? "지난 라운드와 같음" : `지난 라운드 대비 ${change > 0 ? "▲" : "▼"} ${Math.abs(change)}`;
  const xgReady = overview.xgFor != null && overview.xgAgainst != null;
  const diff = xgReady ? overview.goalsFor - overview.xgFor! : null;

  return (
    <div className="grid grid-cols-2 gap-3">
      <Kpi label="세리에A 순위" value={m ? `${m.position}위` : "—"} sub={changeText}
        subTone={change ? (change > 0 ? "good" : "bad") : "muted"} />
      <Kpi label="승점" value={m ? num(m.points) : "—"}
        sub={m ? `${m.played}경기 ${m.won}승 ${m.draw}무 ${m.lost}패` : undefined} />
      <Kpi label="시즌 xG 득 / 실" value={xgReady ? `${num(overview.xgFor, 1)} / ${num(overview.xgAgainst, 1)}` : "—"}
        sub={xgReady ? `실제 득실 ${overview.goalsFor} / ${overview.goalsAgainst}` : "xG 소스(Understat) 점검 중"} />
      <Kpi label="득점 − xG" value={diff == null ? "—" : signed(diff, 1)}
        sub={diff == null ? "xG 복구 후 표시" : diff >= 0 ? "기대보다 많이 넣음" : "기대보다 적게 넣음"}
        subTone={diff == null ? "muted" : diff >= 0 ? "good" : "bad"} />
    </div>
  );
}
