// 뉴스 수집 점검용 (DB에 쓰지 않음): 실제 피드를 읽어 걸러지는 양을 보고,
// GEMINI_API_KEY가 .env에 있으면 Gemini 요약까지 한 번 돌려 결과를 출력한다.
// 실행: deno run --allow-net --allow-env --allow-read scripts/news_dry.ts
import { buildPrompt, credibilityOf, extractArticleText, mentionsMilan, parseFeed, parseOfficialList, sanitizeCurated, type FeedItem, type Source } from "../supabase/functions/news-rss/lib.ts";
import { callGemini } from "../supabase/functions/news-rss/run.ts";

const SOURCES: Source[] = [
  { id: 1, name: "AC Milan (공식)", feed_url: "https://www.acmilan.com/en/news/articles/latest", kind: "official_html", tier: 0, milan_filter: false, credibility: "official" },
  { id: 2, name: "Gianluca Di Marzio", feed_url: "https://www.gianlucadimarzio.com/rss", kind: "rss", tier: 1, milan_filter: true, credibility: "reliable" },
  { id: 3, name: "Fabrizio Romano (YouTube IT)", feed_url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCX1em-uaFMS02Rrk_Bowyng", kind: "youtube", tier: 2, milan_filter: true, credibility: "reliable" },
  { id: 4, name: "SempreMilan", feed_url: "https://sempremilan.com/feed", kind: "rss", tier: null, milan_filter: false, credibility: "reliable" },
  { id: 5, name: "Football Italia", feed_url: "https://football-italia.net/feed/", kind: "rss", tier: null, milan_filter: true, credibility: "reliable" },
  { id: 6, name: "Corriere dello Sport", feed_url: "https://www.corrieredellosport.it/rss/calcio/serie-a/milan", kind: "rss", tier: null, milan_filter: false, credibility: "reliable" },
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

function envFromFile(name: string): string | undefined {
  try {
    const line = Deno.readTextFileSync(new URL("../.env", import.meta.url)).split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim() || undefined;
  } catch { return undefined; }
}

const day = Date.now() - 24 * 3600_000;
const picked: { source: Source; item: FeedItem }[] = [];
for (const s of SOURCES) {
  const body = await (await fetch(s.feed_url, { headers: { "User-Agent": UA } })).text();
  const items = s.kind === "official_html" ? parseOfficialList(body) : parseFeed(body);
  const recent = items.filter((i) => new Date(i.publishedAt).getTime() >= day);
  const kept = recent.filter((i) => !s.milan_filter || mentionsMilan(i));
  console.log(`${s.name.padEnd(30)} 전체 ${String(items.length).padStart(3)} | 24시간 ${String(recent.length).padStart(3)} | 남김 ${String(kept.length).padStart(3)}`);
  for (const item of kept) picked.push({ source: s, item });
}
console.log(`\n24시간 동안 Gemini로 갈 기사: ${picked.length}건`);

const key = Deno.env.get("GEMINI_API_KEY") || envFromFile("GEMINI_API_KEY");
if (!key) {
  console.log("GEMINI_API_KEY가 없어 요약은 건너뜀");
  Deno.exit(0);
}
const sample = picked.slice(0, 12);
// 실제 함수와 같이 원문 본문을 붙인다 (유튜브 제외)
for (const p of sample) {
  if (p.source.kind === "youtube") continue;
  try {
    const html = await (await fetch(p.item.url, { headers: { "User-Agent": UA } })).text();
    const body = extractArticleText(html);
    if (body.length > p.item.description.length) p.item.body = body;
  } catch { /* 소개글로 요약 */ }
  console.log(`본문 ${String(p.item.body?.length ?? 0).padStart(4)}자 | 소개 ${String(p.item.description.length).padStart(4)}자 | ${p.source.name}`);
}
const t0 = Date.now();
const out = await callGemini(key, buildPrompt(sample.map((p, id) => ({ id, source: p.source.name, item: p.item })), []));
console.log(`\nGemini ${sample.length}건 요약: ${((Date.now() - t0) / 1000).toFixed(1)}초\n`);
for (const raw of out) {
  const c = sanitizeCurated(raw);
  const p = sample[c.id];
  const { credibility } = credibilityOf(p.source, c, [
    { name: "Gianluca Di Marzio", tier: 1, aliases: ["Di Marzio"] }, { name: "Peppe Di Stefano", tier: 1, aliases: ["Di Stefano", "Sky Sport"] },
    { name: "Fabrizio Romano", tier: 2, aliases: ["Romano"] }, { name: "Nicolò Schira", tier: 3, aliases: ["Schira"] },
  ]);
  console.log(`[${p.source.name}] ${p.item.title}`);
  console.log(`  밀란=${c.is_milan} 중요도=${c.importance} 신뢰도=${credibility} 인용=${c.cited_reporter} 키=${c.story_key} 주제=${c.topics.join(",")}`);
  if (c.is_milan) console.log(`  ${c.summary_ko.replace(/\n/g, "\n  ")}`);
}
