// news-rss Edge Function: pg_cron이 12분마다 secret key를 apikey 헤더에 담아 부른다.
// verify_jwt는 끄고(supabase/config.toml), 여기서 secret key인지 직접 확인한다.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { resummarize, runNews } from "./run.ts";

function secretKeys(): string[] {
  const keys: string[] = [];
  const json = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (json) {
    try { keys.push(...Object.values(JSON.parse(json) as Record<string, string>)); } catch { /* 형식이 다르면 무시 */ }
  }
  // 예전 방식 service_role 키(JWT)로 예약을 걸었을 때도 받는다
  for (const name of ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
    const v = Deno.env.get(name);
    if (v) keys.push(v);
  }
  return keys.filter(Boolean);
}

Deno.serve(async (req) => {
  const keys = secretKeys();
  const given = req.headers.get("apikey") ?? "";
  if (!given || !keys.includes(given)) {
    // 기록은 남기지 않음(외부 호출로 DB를 채우지 못하게). 대시보드 함수 로그에서만 보인다
    console.warn(`news-rss 거부: apikey ${given ? `불일치 (앞 6자 ${given.slice(0, 6)}…, 길이 ${given.length})` : "없음"}`);
    return new Response("unauthorized", { status: 401 });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const gemini = Deno.env.get("GEMINI_API_KEY");
  const db = createClient(url, given, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: run } = await db.from("job_runs").insert({ job_name: "news-rss", source: "rss", status: "running" }).select("id").single();
  let status = "failed", items = 0, error: string | null = null, details: Record<string, unknown> | null = null;
  try {
    if (!gemini) throw new Error("GEMINI_API_KEY 비밀값이 없습니다");
    const params = new URL(req.url).searchParams;
    const r = params.get("resummarize") === "1"
      // 요약 방식을 바꾼 뒤 저장된 기사 다시 요약 (기본 72시간, ?hours=로 최대 2주)
      // ?skip=N: 최근 N시간은 건너뛰고 그 이전만 (지난 기사를 구간별로 나눠 처리해 함수 자원 한도를 넘지 않게)
      ? await resummarize(db, gemini, Math.min(336, Math.max(1, Number(params.get("hours")) || 72)), Math.max(0, Number(params.get("skip")) || 0))
      : await runNews(db, gemini, { force: params.get("force") === "1" });
    status = r.status;
    items = r.inserted;
    details = { mode: params.get("resummarize") === "1" ? "resummarize" : "collect", fetched: r.fetched,
      candidates: r.candidates, bodies: r.bodies ?? 0, inserted: r.inserted, shown: r.shown, grouped: r.grouped, lineups: r.lineups ?? 0, absences: r.absences ?? 0 };
    error = r.errors.length ? r.errors.join(" | ").slice(0, 2000) : null;
  } catch (e) {
    error = (e as Error).message.slice(0, 2000);
  }
  if (run) {
    await db.from("job_runs").update({ status, finished_at: new Date().toISOString(), items_processed: items, error_message: error, details }).eq("id", run.id);
  }
  return Response.json({ status, items, details, error }, { status: status === "failed" ? 500 : 200 });
});
