// 한 번 실행: 소스 수집 → 밀란 기사 거르기 → Gemini 요약·분류 → 신뢰도·묶기 → 저장
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.119.0";
import { curate,
  buildPrompt, credibilityOf, CURATION_SCHEMA, extractArticleText, mentionedPlayers, mentionsMilan, normalizeUrl, parseFeed,
  parseOfficialList, sha256, betterThan,
  type Curated, type FeedItem, type NewsAbsence, type Reporter, type Source, lineupSlots, matchSquadName, summaryLines,
} from "./lib.ts";
import { parseSkyPredicted, SKY_PREDICTED_URL } from "./sky.ts";

/** 원문 페이지에서 본문을 뽑아 붙인다 (동시에 4개씩). 유튜브는 영상 설명을 그대로 쓴다. 실패하면 소개글로 요약 */
async function attachBodies<T extends { source: Pick<Source, "kind">; item: FeedItem }>(list: T[]): Promise<number> {
  let ok = 0;
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(list.slice(i, i + 4).map(async (c) => {
      if (c.source.kind === "youtube") return;
      try {
        const body = extractArticleText(await fetchText(c.item.url));
        if (body.length > c.item.description.length) { c.item.body = body; ok += 1; }
      } catch { /* 본문을 못 읽으면 소개글로 요약 */ }
    }));
  }
  return ok;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
export const GEMINI_MODEL = "gemini-3.5-flash-lite";
const MAX_PER_RUN = 15;          // 한 번 실행에서 요약하는 기사 수
const GEMINI_BATCH = 5;          // Gemini 한 번 호출에 넣는 기사 수 (많이 묶으면 기사끼리 내용이 섞임)

/** 요약 모델이 "내일 경기"가 어느 경기인지 알 수 있게: 오늘 날짜, 직전·다음 경기 (KST) */
export async function matchContext(db: SupabaseClient, now = new Date()): Promise<string> {
  const fmt = (iso: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", weekday: "short" }).format(new Date(iso));
  const [{ data: last }, { data: next }] = await Promise.all([
    db.from("matches").select("kickoff_at,competition_name,opponent_name,is_home,milan_goals,opponent_goals")
      .not("result", "is", null).order("kickoff_at", { ascending: false }).limit(2),
    db.from("matches").select("kickoff_at,competition_name,opponent_name,is_home")
      .is("result", null).gte("kickoff_at", new Date(now.getTime() - 3 * 3600_000).toISOString()).order("kickoff_at").limit(2),
  ]);
  const lines = [`오늘(KST): ${fmt(now.toISOString())}`];
  for (const m of last ?? []) lines.push(`지난 경기: ${fmt(m.kickoff_at)} ${m.competition_name} ${m.is_home ? "홈" : "원정"} vs ${m.opponent_name} ${m.milan_goals}:${m.opponent_goals}`);
  for (const m of next ?? []) lines.push(`다음 경기: ${fmt(m.kickoff_at)} ${m.competition_name} ${m.is_home ? "홈" : "원정"} vs ${m.opponent_name}`);
  return lines.join("\n");
}
const MAX_AGE_HOURS = 72;        // 이보다 오래된 기사는 건너뜀
const STORY_WINDOW_HOURS = 48;   // 같은 소식으로 묶는 기간
const KNOWN_WINDOW_HOURS = 168;  // Gemini에 "이미 보도된 사건"으로 보여주는 기간 (선임 발표 며칠 뒤 칼럼이 새 소식처럼 요약되지 않게)

type Candidate = { source: Source; item: FeedItem; urlHash: string };

export type RunResult = {
  status: "success" | "partial" | "failed";
  fetched: number; candidates: number; bodies?: number; inserted: number; shown: number; grouped: number; lineups?: number; absences?: number; ratings?: number; stats?: number;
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

type PromptItem = { id: number; source: string; item: FeedItem };

/**
 * 기사 몇 건을 한 번에 요약. 본문이 충분히 긴데 요약이 3줄이 안 되면 그 기사만 따로 한 번 더 요청해
 * 더 긴 쪽을 쓴다 (모델이 가끔 한 줄만 주는 경우).
 */
export async function summarize(apiKey: string, items: PromptItem[], keys: { key: string; title: string }[], context: string): Promise<Curated[]> {
  const out = await callGemini(apiKey, buildPrompt(items, keys, context));
  for (const [idx, o] of out.entries()) {
    const it = items[o.id];
    const body = it?.item.body ?? "";
    if (!it || !o.is_milan || body.length < 600 || summaryLines(o.summary_ko ?? "").length >= 3) continue;
    try {
      const [again] = await callGemini(apiKey, buildPrompt([{ ...it, id: 0 }], keys, context));
      if (again && summaryLines(again.summary_ko ?? "").length > summaryLines(o.summary_ko ?? "").length) out[idx] = { ...again, id: o.id };
    } catch { /* 다시 요청이 실패하면 처음 요약을 쓴다 */ }
  }
  return out;
}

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
    .select("id,name,feed_url,kind,tier,milan_filter,credibility,house_reporter,fetch_interval_minutes,last_fetched_at").eq("is_active", true);
  if (se) throw new Error(`소스 조회 실패: ${se.message}`);

  // 0) Sky Sport 예상 라인업 (다음 세리에A 경기 4일 전부터, 1시간에 한 번)
  try { await syncSkyLineup(db, res); } catch (e) { res.errors.push(`Sky 예상 라인업: ${(e as Error).message}`); }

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
    knownStories(db),
    db.from("news_reporters").select("name,tier,aliases"),
    db.from("players").select("id,name,shirt_number").eq("in_squad", true),
  ]);
  res.bodies = await attachBodies(todo);
  const context = await matchContext(db);
  const keys = recent;
  const curated: Curated[] = [];
  try {
    // 기사끼리 내용이 섞이지 않게 작게 나눠 보낸다. id는 todo 전체 기준 번호로 되돌린다
    for (let i = 0; i < todo.length; i += GEMINI_BATCH) {
      const chunk = todo.slice(i, i + GEMINI_BATCH);
      const out = await summarize(geminiKey, chunk.map((c, j) => ({ id: j, source: c.source.name, item: c.item })), keys, context);
      curated.push(...out.filter((o) => chunk[o.id]).map((o) => ({ ...o, id: o.id + i })));
    }
  } catch (e) {
    res.errors.push((e as Error).message);
    res.status = "failed";
    return res;  // 저장하지 않으면 다음 실행 때 다시 시도
  }

  // 4) 저장: 밀란 기사가 아니어도 기록은 남겨 다시 요약하지 않게 한다 (요약 없음 → 화면에 안 나옴)
  //    오래된 기사부터 저장해야 결장·라인업에서 나중 소식이 이긴다
  curated.sort((a, b) => (todo[a.id]?.item.publishedAt ?? "").localeCompare(todo[b.id]?.item.publishedAt ?? ""));
  for (const raw of curated) {
    const c = todo[raw.id];
    if (!c) continue;
    const k = curate(raw, c.source, c.item);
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
    if (k.lineup && !NOT_FIRST_TEAM.test(c.item.title)) await saveLineup(db, res, { id: ins.id, published_at: row.published_at, url: row.url,
      source: sourceLabel(k.cited_reporter, c.source.name), outlet: c.source.name }, k.lineup, players ?? [], k.lineup.is_official === true && credibility === "official");
    if (k.absences?.length && credibility !== "rumor") await saveAbsences(db, res, { published_at: row.published_at, url: row.url }, k.absences, players ?? [], absenceTrusted(k));
    if ((k.ratings?.length || k.stats?.length) && credibility !== "rumor") await saveMatchNumbers(db, res, { id: ins.id, published_at: row.published_at, url: row.url }, k, players ?? []);
    const ids = mentionedPlayers(c.item, players ?? []);
    if (ids.length) await db.from("news_article_players").insert(ids.map((player_id) => ({ article_id: ins.id, player_id })));
  }
  return finish(res);
}

/**
 * 이미 저장된 밀란 기사를 원문 본문으로 다시 요약한다 (요약 방식을 바꾼 뒤 한 번 돌리는 용도).
 * 같은 소식 묶기(story_key, is_primary)는 그대로 두고 요약·주제·인용 기자·중요도·신뢰도만 고친다.
 */
export async function resummarize(db: SupabaseClient, geminiKey: string, hours = 72, skip = 0): Promise<RunResult> {
  const res: RunResult = { status: "success", fetched: 0, candidates: 0, inserted: 0, shown: 0, grouped: 0, errors: [] };
  const [{ data: rows, error }, { data: sources }, { data: reporters }, { data: players }] = await Promise.all([
    db.from("news_articles").select("id,title,url,published_at,source_id").not("summary_ko", "is", null)
      .gte("published_at", hoursAgo(hours)).lt("published_at", hoursAgo(skip)).order("published_at", { ascending: false }),
    db.from("news_sources").select("id,name,feed_url,kind,tier,milan_filter,credibility,house_reporter"),
    db.from("news_reporters").select("name,tier,aliases"),
    db.from("players").select("id,name,shirt_number").eq("in_squad", true),
  ]);
  if (error) throw new Error(error.message);
  // 오래된 기사부터 처리해야 나중 소식(복귀 등)이 이전 소식을 덮는다
  const list = [...(rows ?? [])].reverse().map((r) => ({
    id: r.id as number,
    source: (sources ?? []).find((s) => s.id === r.source_id) as Source,
    item: { title: r.title, url: r.url, publishedAt: r.published_at, description: "" } as FeedItem,
  })).filter((x) => x.source);
  res.candidates = list.length;
  res.bodies = await attachBodies(list);

  const context = await matchContext(db);
  for (let i = 0; i < list.length; i += GEMINI_BATCH) {
    const batch = list.slice(i, i + GEMINI_BATCH);
    // 다시 요약할 때도 "그 기사 이전" 7일의 소식을 이미 보도된 것으로 보여준다
    const { data: known } = await knownStories(db, batch[0].item.publishedAt);
    let out: Curated[];
    try {
      out = await summarize(geminiKey, batch.map((b, id) => ({ id, source: b.source.name, item: b.item })), known, context);
    } catch (e) {
      res.errors.push((e as Error).message);
      continue;
    }
    for (const raw of out) {
      const b = batch[raw.id];
      if (!b) continue;
      const k = curate(raw, b.source, b.item);
      if (!k.is_milan) continue;
      const { credibility } = credibilityOf(b.source, k, (reporters ?? []) as Reporter[]);
      const { error: ue } = await db.from("news_articles").update({
        summary_ko: k.summary_ko, topics: k.topics, cited_reporter: k.cited_reporter, importance: k.importance,
        credibility, summarized_at: new Date().toISOString(),
      }).eq("id", b.id);
      if (ue) res.errors.push(ue.message); else res.inserted += 1;
      // 다시 요약에서는 라인업·결장을 건드리지 않는다: 지난 기사가 지금 상태(다음 경기 라인업, 이미 끝난 부상)를 되돌리기 때문
      if ((k.ratings?.length || k.stats?.length) && credibility !== "rumor") await saveMatchNumbers(db, res, { id: b.id, published_at: b.item.publishedAt, url: b.item.url }, k, players ?? []);
    }
  }
  return finish(res);
}

/** "Di Marzio" · "Gianluca Di Marzio" 처럼 겹치면 매체 이름만 */
function sourceLabel(reporter: string | null, source: string): string {
  if (!reporter || source.toLowerCase().includes(reporter.toLowerCase())) return source;
  return `${reporter} · ${source}`;
}

/**
 * 기사 속 라인업을 다음 경기(8일 안)에 저장.
 * - 예상(predicted): 같은 경기에 더 최근 기사의 예상이 이미 있으면 덮어쓰지 않는다.
 * - 구단 공식 발표(official): 실제 선발(actual)로 저장. Transfermarkt 실제 선발(선수 위치까지 있음)이 있으면 그대로 둔다.
 * 이미 끝난 경기는 건드리지 않는다.
 */
/** before 직전 7일 대표 기사의 story_key (키마다 가장 최근 제목 하나). before 기본값 = 지금 */
async function knownStories(db: SupabaseClient, before?: string): Promise<{ data: { key: string; title: string }[] }> {
  const end = before ? new Date(before) : new Date();
  const start = new Date(end.getTime() - KNOWN_WINDOW_HOURS * 3_600_000);
  const { data } = await db.from("news_articles").select("story_key,title").eq("is_primary", true).not("story_key", "is", null)
    .gte("published_at", start.toISOString()).lt("published_at", end.toISOString())
    .order("published_at", { ascending: false }).limit(300);
  const seen = new Map<string, string>();
  for (const r of (data ?? []) as { story_key: string; title: string }[]) if (!seen.has(r.story_key)) seen.set(r.story_key, r.title);
  return { data: [...seen].slice(0, 100).map(([key, title]) => ({ key, title })) };
}

/**
 * 기사 속 언론 평점·기록 수치 저장. 경기는 기사 시각 기준 4일 안에 킥오프한 가장 최근 밀란 경기.
 * 평점은 (경기, 매체, 선수)마다 최신 값으로 덮고, 수치는 기사 단위로 지우고 다시 넣는다(다시 요약해도 중복 없음).
 */
/** 1군이 아닌 경기 (제목에 보이면 라인업을 저장하지 않는다) */
const NOT_FIRST_TEAM = /primavera|futuro|femminile|women|u-?19|u-?23|under\s?\d{2}|youth|giovanili/i;

async function saveMatchNumbers(
  db: SupabaseClient, res: RunResult, article: { id: number; published_at: string; url: string }, k: Curated,
  players: { id: number; name: string }[],
): Promise<void> {
  const until = new Date(article.published_at);
  const from = new Date(until.getTime() - 4 * 86_400_000);
  const { data: m } = await db.from("matches").select("id").lte("kickoff_at", until.toISOString()).gte("kickoff_at", from.toISOString())
    .order("kickoff_at", { ascending: false }).limit(1).maybeSingle();
  const matchId = (m as { id: number } | null)?.id ?? null;
  const now = new Date().toISOString();
  if (matchId && k.ratings?.length) {
    const rows = k.ratings.map((r) => ({
      match_id: matchId, outlet: r.outlet, player_name: r.player, player_id: matchSquadName(r.player, players),
      score: r.score, article_id: article.id, source_url: article.url, updated_at: now,
    }));
    const { error } = await db.from("media_ratings").upsert(rows, { onConflict: "match_id,outlet,player_name" });
    if (error) res.errors.push(`평점 저장 실패: ${error.message}`); else res.ratings = (res.ratings ?? 0) + rows.length;
  }
  if (k.stats?.length) {
    await db.from("article_stats").delete().eq("article_id", article.id);
    const rows = k.stats.filter((x) => x.period === "season" || matchId).map((x) => ({
      match_id: x.period === "last_match" ? matchId : null, scope: x.scope,
      player_id: x.player ? matchSquadName(x.player, players) : null, player_name: x.player,
      label: x.label_ko, value: x.value, article_id: article.id, source_url: article.url,
    }));
    const { error } = await db.from("article_stats").insert(rows);
    if (error) res.errors.push(`기록 저장 실패: ${error.message}`); else res.stats = (res.stats ?? 0) + rows.length;
  }
}

/**
 * Sky Sport 예상 라인업 페이지에서 밀란 선발을 읽어 predicted_lineups(outlet "Sky Sport")에 저장.
 * 다음 세리에A 경기가 4일 안이고, 지난 확인이 1시간 넘었을 때만 페이지를 받는다.
 */
async function syncSkyLineup(db: SupabaseClient, res: RunResult): Promise<void> {
  const now = Date.now();
  const { data: m } = await db.from("matches").select("id,opponent_name,kickoff_at").eq("competition_code", "SA").is("result", null)
    .gte("kickoff_at", new Date(now).toISOString()).lte("kickoff_at", new Date(now + 4 * 86_400_000).toISOString())
    .order("kickoff_at").limit(1).maybeSingle();
  const match = m as { id: number; opponent_name: string; kickoff_at: string } | null;
  if (!match) return;
  const { data: prev } = await db.from("predicted_lineups").select("updated_at").eq("match_id", match.id).eq("outlet", "Sky Sport").maybeSingle();
  if (prev && now - new Date(prev.updated_at).getTime() < 55 * 60_000) return;
  const sky = parseSkyPredicted(await fetchText(SKY_PREDICTED_URL));
  if (!sky) return;
  // 페이지의 경기가 우리 다음 경기인지 (상대 이름 첫 단어가 블록 id에 있어야)
  const opp = match.opponent_name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[\s.]+/).find((w) => w.length > 2 && !["ac", "fc", "us", "ssc", "calcio"].includes(w));
  if (!opp || !sky.match.includes(opp)) return;
  const slots = lineupSlots(sky.formation, sky.players.map((p) => p.name));
  if (!slots) return;
  const { data: squad } = await db.from("players").select("id,name,shirt_number").eq("in_squad", true);
  const players = (squad ?? []) as { id: number; name: string; shirt_number: number | null }[];
  const rows = slots.map((s, i) => {
    const shirt = sky.players[i].shirt;
    const byShirt = shirt != null ? players.find((p) => p.shirt_number === shirt && p.name.toLowerCase().includes(s.name.toLowerCase().split(" ").at(-1)!)) : undefined;
    const id = byShirt?.id ?? matchSquadName(s.name, players);
    return { player_id: id, name: s.name, shirt: shirt ?? players.find((p) => p.id === id)?.shirt_number ?? null, x: s.x, y: s.y, captain: false };
  });
  const { error } = await db.from("predicted_lineups").upsert({
    match_id: match.id, outlet: "Sky Sport", formation: sky.formation, players: rows,
    source_name: "Sky Sport", source_url: SKY_PREDICTED_URL, article_id: null, updated_at: new Date(now).toISOString(),
  }, { onConflict: "match_id,outlet" });
  if (error) res.errors.push(`Sky 예상 라인업 저장 실패: ${error.message}`); else res.lineups = (res.lineups ?? 0) + 1;
}

async function saveLineup(
  db: SupabaseClient, res: RunResult,
  article: { id: number; published_at: string; url: string; source: string; outlet: string },
  lineup: { formation: string; players: string[] },
  players: { id: number; name: string; shirt_number: number | null }[],
  official = false,
): Promise<void> {
  const slots = lineupSlots(lineup.formation, lineup.players);
  if (!slots) return;
  const published = new Date(article.published_at).getTime();
  const { data: next } = await db.from("matches").select("id,kickoff_at")
    .is("result", null).gte("kickoff_at", new Date(published).toISOString())
    .lte("kickoff_at", new Date(published + 8 * 86_400_000).toISOString())
    .order("kickoff_at", { ascending: true }).limit(1);
  const match = next?.[0];
  if (!match) return;
  const rows = slots.map((s) => {
    const id = matchSquadName(s.name, players);
    return { player_id: id, name: s.name, shirt: players.find((p) => p.id === id)?.shirt_number ?? null, x: s.x, y: s.y, captain: false };
  });
  if (official) {
    const { data: prev } = await db.from("match_lineups").select("updated_at,source_name").eq("match_id", match.id).eq("kind", "actual").maybeSingle();
    if (prev && (prev.source_name === "Transfermarkt" || prev.source_name === "ESPN" || new Date(prev.updated_at).getTime() > published)) return;
    const { error } = await db.from("match_lineups").upsert({
      match_id: match.id, kind: "actual", formation: lineup.formation, players: rows,
      source_name: article.source, source_url: article.url, article_id: article.id, updated_at: article.published_at,
    }, { onConflict: "match_id,kind" });
    if (error) { res.errors.push(`라인업 저장 실패: ${error.message}`); return; }
  } else {
    // 예상 라인업은 매체마다 따로 (같은 매체의 더 새 기사만 덮는다)
    const { data: prev } = await db.from("predicted_lineups").select("updated_at").eq("match_id", match.id).eq("outlet", article.outlet).maybeSingle();
    if (prev && new Date(prev.updated_at).getTime() > published) return;
    const { error } = await db.from("predicted_lineups").upsert({
      match_id: match.id, outlet: article.outlet, formation: lineup.formation, players: rows,
      source_name: article.source, source_url: article.url, article_id: article.id, updated_at: article.published_at,
    }, { onConflict: "match_id,outlet" });
    if (error) { res.errors.push(`예상 라인업 저장 실패: ${error.message}`); return; }
  }
  res.lineups = (res.lineups ?? 0) + 1;
  // 선발(예상·공식)에 이름이 오른 선수는 뛸 수 있는 상태 → 그 기사보다 먼저 뉴스로 잡힌 결장은 끝낸다
  const ids = rows.map((r) => r.player_id).filter((x): x is number => !!x);
  if (ids.length) {
    await db.from("absences").update({ is_current: false }).in("player_id", ids).eq("is_current", true)
      .eq("source", "news").lte("started_on", article.published_at.slice(0, 10));
  }
}

/** 결장(out)을 새로 만들 만큼 믿을 기사: 부상 기사이거나 구단 공식 발표 */
function absenceTrusted(k: Curated): boolean {
  return k.is_official_announcement || k.story_key.startsWith("injury:") || k.topics.includes("injury") && !k.story_key.startsWith("lineup:") && !k.story_key.startsWith("preview:");
}

/**
 * 기사에 사실로 나온 부상·징계를 결장 목록에 반영 (루머 기사는 부르지 않는다).
 * - out : 그 선수의 현재 결장 기록이 없으면 새로 만든다 (source=news). 있으면 복귀 예정일만 더 최근 기사 기준으로 고친다.
 * - back: 그 선수의 현재 결장 기록을 끝난 것으로 표시한다.
 */
async function saveAbsences(
  db: SupabaseClient, res: RunResult, article: { published_at: string; url: string },
  list: NewsAbsence[], players: { id: number; name: string }[], trusted: boolean,
): Promise<void> {
  const day = article.published_at.slice(0, 10);
  // 모델이 연도를 틀리게 계산할 때가 있다 (예: 2025-12-07). 기사 날짜보다 이르면 기사 연도로 고치고, 그래도 이르면 버린다
  const fixDate = (d: string | null): string | null => {
    if (!d || d >= day) return d;
    const sameYear = `${day.slice(0, 4)}${d.slice(4)}`;
    return sameYear >= day ? sameYear : null;
  };
  for (const raw of list) {
    const a = { ...raw, return_date: fixDate(raw.return_date) };
    const pid = matchSquadName(a.player, players);
    if (!pid) continue;
    const { data: cur } = await db.from("absences").select("id,kind,updated_at").eq("player_id", pid).eq("is_current", true);
    if (a.status === "back") {
      // 기사보다 나중에 갱신된 결장 기록은 건드리지 않는다 (예: 복귀 뒤 다시 다친 경우)
      const stale = (cur ?? []).filter((c) => new Date(c.updated_at) <= new Date(article.published_at)).map((c) => c.id);
      if (stale.length) await db.from("absences").update({ is_current: false }).in("id", stale);
      continue;
    }
    if (!trusted) continue;  // 예상 라인업·프리뷰 기사의 결장 언급은 복귀(back)만 반영
    const same = (cur ?? []).find((c) => c.kind === a.kind);
    if (same) {
      // 복귀 예정일을 고치면 출처도 그 기사로 바꾼다 (화면의 날짜와 '뉴스 기준' 링크가 같은 기사를 가리키게)
      if (a.return_date && new Date(same.updated_at) <= new Date(article.published_at)) {
        await db.from("absences").update({ until_on: a.return_date, source_url: article.url }).eq("id", same.id).eq("source", "news");
        await db.from("absences").update({ until_on: a.return_date }).eq("id", same.id).neq("source", "news");
      }
      continue;
    }
    const { error } = await db.from("absences").upsert({
      player_id: pid, kind: a.kind, reason: a.reason, started_on: day, until_on: a.return_date,
      is_current: true, source: "news", source_url: article.url,
    }, { onConflict: "player_id,kind,started_on", ignoreDuplicates: true });
    if (error) res.errors.push(`결장 저장 실패: ${error.message}`);
    else res.absences = (res.absences ?? 0) + 1;
  }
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
