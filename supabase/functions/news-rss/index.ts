// news-rss Edge Function: pg_cron이 12분마다 secret key를 apikey 헤더에 담아 부른다.
// verify_jwt는 끄고(supabase/config.toml), 여기서 secret key인지 직접 확인한다.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { runNews } from "./run.ts";

function secretKeys(): string[] {
  const keys: string[] = [];
  const json = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (json) {
    try { keys.push(...Object.values(JSON.parse(json) as Record<string, string>)); } catch { /* 형식이 다르면 무시 */ }
  }
  const single = Deno.env.get("SUPABASE_SECRET_KEY");
  if (single) keys.push(single);
  return keys.filter(Boolean);
}

Deno.serve(async (req) => {
  const keys = secretKeys();
  const given = req.headers.get("apikey") ?? "";
  if (!given || !keys.includes(given)) return new Response("unauthorized", { status: 401 });

  const url = Deno.env.get("SUPABASE_URL")!;
  const gemini = Deno.env.get("GEMINI_API_KEY");
  const db = createClient(url, given, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: run } = await db.from("job_runs").insert({ job_name: "news-rss", source: "rss", status: "running" }).select("id").single();
  let status = "failed", items = 0, error: string | null = null, details: Record<string, unknown> | null = null;
  try {
    if (!gemini) throw new Error("GEMINI_API_KEY 비밀값이 없습니다");
    const force = new URL(req.url).searchParams.get("force") === "1";
    const r = await runNews(db, gemini, { force });
    status = r.status;
    items = r.inserted;
    details = { fetched: r.fetched, candidates: r.candidates, inserted: r.inserted, shown: r.shown, grouped: r.grouped };
    error = r.errors.length ? r.errors.join(" | ").slice(0, 2000) : null;
  } catch (e) {
    error = (e as Error).message.slice(0, 2000);
  }
  if (run) {
    await db.from("job_runs").update({ status, finished_at: new Date().toISOString(), items_processed: items, error_message: error, details }).eq("id", run.id);
  }
  return Response.json({ status, items, details, error }, { status: status === "failed" ? 500 : 200 });
});
