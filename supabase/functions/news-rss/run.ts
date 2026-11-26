// 한 번 실행: 소스 수집 → 밀란 기사 거르기 → Gemini 요약·분류 → 신뢰도·묶기 → 저장
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.119.0";
import {
  buildPrompt, credibilityOf, CURATION_SCHEMA, mentionedPlayers, mentionsMilan, normalizeUrl, parseFeed,
  parseOfficialList, sanitizeCurated, sha256, betterThan,
  type Curated, type FeedItem, type Reporter, type Source,
} from "./lib.ts";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
export const GEMINI_MODEL = "gemini-3.5-flash-lite";
const MAX_PER_RUN = 15;          // 한 번에 Gemini로 보내는 기사 수 (무료 한도 아끼려고 한 번에 묶음)
const MAX_AGE_HOURS = 72;        // 이보다 오래된 기사는 건너뜀
const STORY_WINDOW_HOURS = 48;   // 같은 소식으로 묶는 기간

type Candidate = { source: Source; item: FeedItem; urlHash: string };

export type RunResult = {
  status: "success" | "partial" | "failed";
  fetched: number; candidates: number; inserted: number; shown: number; grouped: number;
  errors: string[];
};

async function fetchText(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20_000) });
  if (r.status === 403 || r.status === 429) throw new Error(`차단 ${r.status}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return await r.text();
}

// 무료 등급은 몰릴 때 503이 난다. 잠시 쉬고 다시, 그래도 안 되면 다른 무료 모델로 한 번 더.
// gemini-3.6-flash는 가격 페이지 기준 2026-12-31까지 무료 (그 뒤엔 무료 등급 키라 요금 대신 오류가 난다).
const FALLBACK_MODEL = "gemini-3.6-flash";
const RETRY_DELAYS_MS = [4_000, 12_000];
const TRANSIENT = new Set([429, 500, 502, 503, 504]);

export async function callGemini(apiKey: string, prompt: string): Promise<Curated[]> {
  let lastError: Error | null = null;
  const attempts = [...RETRY_DELAYS_MS.map((d) => ({ model: GEMINI_MODEL, waitBefore: d })), { model: FALLBACK_MODEL, waitBefore: 2_000 }];
  for (const [i, { model, waitBefore }] of [{ model: GEMINI_MODEL, waitBefore: 0 }, ...attempts].entries()) {
    if (waitBefore) await new Promise((r) => setTimeout(r, waitBefore));
    try {
      return await callGeminiOnce(apiKey, model, prompt);
    } catch (e) {
      lastError = e as Error;
      const status = Number((e as Error).message.match(/Gemini HTTP (\d+)/)?.[1]);
      if (!TRANSIENT.has(status)) throw e;  // 키·요청 형식 문제는 다시 해도 같다
      console.warn(`Gemini 일시 오류 (${model}, 시도 ${i + 1}): ${status}`);
    }
  }
  throw lastError ?? new Error("Gemini 실패");
}

async function callGeminiOnce(apiKey: string, model: string, prompt: string): Promise<Curated[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: CURATION_SCHEMA, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const data = await r.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error("Gemini 응답이 배열이 아님");
  return parsed as Curated[];
}

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

export async function runNews(db: SupabaseClient, geminiKey: string, opts: { force?: boolean } = {}): Promise<RunResult> {
  const res: RunResult = { status: "success", fetched: 0, candidates: 0, inserted: 0, shown: 0, grouped: 0, errors: [] };

  const { data: sources, error: se } = await db.from("news_sources")
    .select("id,name,feed_url,kind,tier,milan_filter,credibility,fetch_interval_minutes,last_fetched_at").eq("is_active", true);
  if (se) throw new Error(`소스 조회 실패: ${se.message}`);

  // 1) 수집 (소스마다 수집 간격을 지킨다)
  const now = Date.now();
  const fresh: Candidate[] = [];
  for (const s of sources ?? []) {
    const due = opts.force || !s.last_fetched_at || now - new Date(s.last_fetched_at).getTime() >= s.fetch_interval_minutes * 60_000 - 30_000;
    if (!due) continue;
    try {
      const body = await fetchText(s.feed_url);
      const items = s.kind === "official_html" ? parseOfficialList(body) : parseFeed(body);
      res.fetched += items.length;
      for (const item of items) {
        if (new Date(item.publishedAt).getTime() < now - MAX_AGE_HOURS * 3600_000) continue;
        if (s.milan_filter && !mentionsMilan(item)) continue;
        const url = normalizeUrl(item.url);
        fresh.push({ source: s as Source, item: { ...item, url }, urlHash: await sha256(url) });
      }
      await db.from("news_sources").update({ last_fetched_at: new Date().toISOString() }).eq("id", s.id);
    } catch (e) {
      res.errors.push(`${s.name}: ${(e as Error).message}`);
    }
  }

  // 2) 이미 저장한 기사 제외
  const hashes = [...new Set(fresh.map((c) => c.urlHash))];
  const known = new Set<string>();
  for (let i = 0; i < hashes.length; i += 100) {
    const { data } = await db.from("news_articles").select("url_hash").in("url_hash", hashes.slice(i, i + 100));
    for (const r of data ?? []) known.add(r.url_hash);
  }
  const seenInRun = new Set<string>();
  const todo = fresh
    .filter((c) => !known.has(c.urlHash) && !seenInRun.has(c.urlHash) && seenInRun.add(c.urlHash))
    .sort((a, b) => (a.source.tier ?? 9) - (b.source.tier ?? 9) || b.item.publishedAt.localeCompare(a.item.publishedAt))
    .slice(0, MAX_PER_RUN);
  res.candidates = todo.length;
  if (todo.length === 0) return finish(res);

  // 3) Gemini로 한 번에 요약·분류
  const [{ data: recent }, { data: reporters }, { data: players }] = await Promise.all([
    db.from("news_articles").select("story_key,title").eq("is_primary", true).not("story_key", "is", null)
      .gte("published_at", hoursAgo(STORY_WINDOW_HOURS)).order("published_at", { ascending: false }).limit(60),
    db.from("news_reporters").select("name,tier,aliases"),
    db.from("players").select("id,name").eq("in_squad", true),
  ]);
  let curated: Curated[];
  try {
    curated = await callGemini(geminiKey, buildPrompt(
      todo.map((c, i) => ({ id: i, source: c.source.name, item: c.item })),
      (recent ?? []).map((r) => ({ key: r.story_key, title: r.title })),
    ));
  } catch (e) {
    res.errors.push((e as Error).message);
    res.status = "failed";
    return res;  // 저장하지 않으면 다음 실행 때 다시 시도
  }

  // 4) 저장: 밀란 기사가 아니어도 기록은 남겨 다시 요약하지 않게 한다 (요약 없음 → 화면에 안 나옴)
  for (const raw of curated) {
    const c = todo[raw.id];
    if (!c) continue;
    const k = sanitizeCurated(raw);
    const { credibility, tier } = credibilityOf(c.source, k, (reporters ?? []) as Reporter[]);
    const row = {
      source_id: c.source.id, title: c.item.title.slice(0, 500), url: c.item.url, url_hash: c.urlHash,
      published_at: c.item.publishedAt,
      summary_ko: k.is_milan ? k.summary_ko : null,
      credibility, topics: k.is_milan ? k.topics : ["other"],
      cited_reporter: k.cited_reporter, story_key: k.is_milan ? k.story_key : null,
      importance: k.is_milan ? k.importance : 1,
      is_primary: k.is_milan,
      summarized_at: new Date().toISOString(),
    };

    // 같은 소식이 이미 있으면 더 나은 쪽만 대표로
    if (row.is_primary && row.story_key) {
      const { data: same } = await db.from("news_articles")
        .select("id,credibility,published_at,cited_reporter,source_id").eq("story_key", row.story_key).eq("is_primary", true)
        .gte("published_at", hoursAgo(STORY_WINDOW_HOURS));
      for (const s of same ?? []) {
        const sTier = credibilityTier(s, sources as Source[], (reporters ?? []) as Reporter[]);
        if (betterThan({ credibility: row.credibility, tier, published_at: row.published_at },
                       { credibility: s.credibility, tier: sTier, published_at: s.published_at })) {
          await db.from("news_articles").update({ is_primary: false }).eq("id", s.id);
        } else {
          row.is_primary = false;
        }
        res.grouped += 1;
      }
    }

    const { data: ins, error } = await db.from("news_articles").insert(row).select("id").single();
    if (error) {
      if (!error.message.includes("duplicate")) res.errors.push(`저장 실패: ${error.message}`);
      continue;
    }
    res.inserted += 1;
    if (row.is_primary) res.shown += 1;
    const ids = mentionedPlayers(c.item, players ?? []);
    if (ids.length) await db.from("news_article_players").insert(ids.map((player_id) => ({ article_id: ins.id, player_id })));
  }
  return finish(res);
}

function credibilityTier(a: { cited_reporter: string | null; source_id: number }, sources: Source[], reporters: Reporter[]): number | null {
  const src = sources.find((s) => s.id === a.source_id);
  if (src?.tier === 0) return 0;
  const name = (a.cited_reporter ?? "").toLowerCase();
  const r = reporters.find((x) => [x.name, ...x.aliases].some((al) => al && name.includes(al.toLowerCase())));
  return r ? Number(r.tier) : src?.tier ?? null;
}

function finish(res: RunResult): RunResult {
  res.errors = [...new Set(res.errors)];  // 같은 오류가 기사마다 반복되면 한 번만
  if (res.status !== "failed" && res.errors.length) res.status = "partial";
  return res;
}
