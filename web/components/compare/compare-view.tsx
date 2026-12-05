"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Metrics = {
  appearances: number; minutes: number; goals: number; assists: number; ga90: number | null; yellow: number;
  startPct: number | null; winPct: number | null; ppg: number | null; onPer90: number | null;
};
export type ComparePlayer = {
  id: number; name: string; shirt: number | null; group: string; photo: string | null; age: number | null;
  salary: number | null; contract: string | null; byScope: Record<"SA" | "ALL", Metrics>;
};

/** 비교 줄: better = 큰 값이 좋은지(true) / 작은 값이 좋은지(false) / 비교 안 함(null) */
const ROWS: { key: keyof Metrics; label: string; fmt: (v: number) => string; better: boolean | null }[] = [
  { key: "appearances", label: "출장", fmt: (v) => `${v}경기`, better: true },
  { key: "minutes", label: "출전시간", fmt: (v) => `${v.toLocaleString("ko-KR")}′`, better: true },
  { key: "startPct", label: "선발 비율", fmt: (v) => `${v}%`, better: true },
  { key: "goals", label: "골", fmt: (v) => String(v), better: true },
  { key: "assists", label: "도움", fmt: (v) => String(v), better: true },
  { key: "ga90", label: "90분당 공격포인트", fmt: (v) => v.toFixed(2), better: true },
  { key: "yellow", label: "경고", fmt: (v) => String(v), better: false },
  { key: "winPct", label: "뛴 경기 승률", fmt: (v) => `${v}%`, better: true },
  { key: "ppg", label: "뛴 경기 평균 승점", fmt: (v) => v.toFixed(2), better: true },
  { key: "onPer90", label: "뛸 때 90분당 득실차", fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`, better: true },
];
const GROUP = { GK: "골키퍼", DF: "수비수", MF: "미드필더", FW: "공격수" } as Record<string, string>;

export function CompareView({ players }: { players: ComparePlayer[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const byMinutes = [...players].sort((x, y) => y.byScope.ALL.minutes - x.byScope.ALL.minutes);
  const a = players.find((p) => p.id === Number(params.get("a"))) ?? byMinutes.find((p) => p.group === "FW") ?? byMinutes[0];
  // b가 없으면 같은 포지션에서 출전시간이 가장 많은 다른 선수
  const b = players.find((p) => p.id === Number(params.get("b")) && p.id !== a.id)
    ?? byMinutes.find((p) => p.group === a.group && p.id !== a.id) ?? byMinutes.find((p) => p.id !== a.id)!;

  const set = (key: "a" | "b", id: string) => {
    const q = new URLSearchParams(params.toString());
    q.set("a", String(a.id)); q.set("b", String(b.id)); q.set(key, id);
    router.replace(`${path}?${q.toString()}`, { scroll: false });
  };
  const options = (exclude: number) => Object.entries(GROUP).map(([g, label]) => (
    <optgroup key={g} label={label}>
      {players.filter((p) => p.group === g && p.id !== exclude).map((p) => <option key={p.id} value={p.id}>{p.shirt ?? "-"} {p.name}</option>)}
    </optgroup>
  ));

  return (
    <div className="rounded-lg border border-line bg-surface p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-6">
        {([["a", a, b.id], ["b", b, a.id]] as const).map(([key, p, other]) => (
          <div key={key} className={`flex flex-col items-center gap-2 text-center ${key === "b" ? "" : ""}`}>
            <span className={`relative inline-flex h-20 w-20 items-center justify-center overflow-hidden rounded-full font-display text-2xl text-white ${key === "a" ? "bg-red" : "bg-[#5a5a5a]"}`}>
              {p.photo ? <Image src={p.photo} alt="" fill sizes="80px" className="object-cover object-top" /> : p.shirt ?? p.name.slice(0, 2)}
            </span>
            <Link href={`/players/${p.id}`} className="font-bold hover:text-red-ink">{p.name}</Link>
            <p className="text-xs text-muted">{GROUP[p.group]} · {p.age ?? "—"}세 · 계약 {p.contract ?? "—"}</p>
            <label className="w-full">
              <span className="sr-only">{key === "a" ? "첫 번째" : "두 번째"} 선수</span>
              <select value={p.id} onChange={(e) => set(key, e.target.value)}
                className="min-h-11 w-full rounded-md border border-line-2 bg-surface-2 px-2 text-sm">{options(other)}</select>
            </label>
          </div>
        ))}
      </div>

      {(["SA", "ALL"] as const).map((s) => (
        <table key={s} className={`mt-5 w-full text-sm ${s === "SA" ? "scope-sa" : "scope-all"}`}>
          <caption className="sr-only">{s === "SA" ? "세리에A" : "전 대회"} 비교</caption>
          <tbody>
            {ROWS.map((r) => {
              const va = a.byScope[s][r.key], vb = b.byScope[s][r.key];
              const win = va == null || vb == null || va === vb || r.better == null ? null : (va > vb) === r.better ? "a" : "b";
              const max = Math.max(Math.abs(va ?? 0), Math.abs(vb ?? 0), 0.0001);
              return (
                <tr key={r.key} className="border-b border-line last:border-0">
                  <td className={`tabular w-[38%] py-2 text-right ${win === "a" ? "font-bold" : "text-ink-2"}`}>
                    <div className="flex items-center justify-end gap-2">
                      {va == null ? "—" : r.fmt(va)}
                      <span className="hidden h-2 rounded-l-sm bg-red sm:inline-block" style={{ width: `${(Math.abs(va ?? 0) / max) * 80}px` }} />
                    </div>
                  </td>
                  <td className="w-[24%] px-1 py-2 text-center text-xs text-muted">{r.label}</td>
                  <td className={`tabular w-[38%] py-2 ${win === "b" ? "font-bold" : "text-ink-2"}`}>
                    <div className="flex items-center gap-2">
                      <span className="hidden h-2 rounded-r-sm bg-[#8a8a8a] sm:inline-block" style={{ width: `${(Math.abs(vb ?? 0) / max) * 80}px` }} />
                      {vb == null ? "—" : r.fmt(vb)}
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr>
              <td className="tabular py-2 text-right text-ink-2">{a.salary ? `€${(a.salary / 1e6).toFixed(1)}M` : "—"}</td>
              <td className="px-1 py-2 text-center text-xs text-muted">연봉 (추정)</td>
              <td className="tabular py-2 text-ink-2">{b.salary ? `€${(b.salary / 1e6).toFixed(1)}M` : "—"}</td>
            </tr>
          </tbody>
        </table>
      ))}
    </div>
  );
}
