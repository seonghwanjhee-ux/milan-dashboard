import { assertEquals } from "jsr:@std/assert@1.0.13";
import { parseSkyPredicted } from "./sky.ts";
import { curate, statedFormation, usefulStat, withHouseReporter,
  betterThan, credibilityOf, mentionedPlayers, mentionsMilan, normalizeUrl, parseFeed, parseOfficialList,
  formationLines, lineupSlots, matchSquadName, reporterTier, sanitizeCurated, summaryLines, type Curated, type Reporter,
} from "./lib.ts";

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
<item><title>Milan, Di Marzio: talks for Endrick &amp; more</title><link>https://ex.com/a?utm_source=rss</link>
<pubDate>Wed, 26 Nov 2026 12:05:00 +0000</pubDate><description><![CDATA[<p>According to <b>Di Marzio</b>, Milan...</p>]]></description></item>
<item><title>Inter win again</title><link>https://ex.com/b/</link><pubDate>Wed, 26 Nov 2026 11:00:00 +0000</pubDate><description>Inter...</description></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<entry><title>MILAN: colpo Endrick?</title><link rel="alternate" href="https://www.youtube.com/watch?v=abc"/>
<published>2026-11-26T01:27:27+00:00</published><media:group><media:description>Novità sul Milan</media:description></media:group></entry>
</feed>`;

const OFFICIAL = `<a href="/en/news/articles/awards">Awards</a>
<a href="/en/news/articles/awards/2026-11-23/pulisic-is-the-mvp-from-ac-milan-vs-frosinone"><img src="x.jpg"/></a>
<a href="/en/news/articles/awards/2026-11-23/pulisic-is-the-mvp-from-ac-milan-vs-frosinone"><h3>Pulisic is the MVP from AC Milan vs Frosinone</h3></a>
<a href="/en/news/articles/first-team/2026-11-25/training-session">training</a>`;

Deno.test("RSS: 제목·주소·날짜·소개 (HTML 제거)", () => {
  const items = parseFeed(RSS);
  assertEquals(items.length, 2);
  assertEquals(items[0].title, "Milan, Di Marzio: talks for Endrick & more");
  assertEquals(items[0].publishedAt, "2026-11-26T12:05:00.000Z");
  assertEquals(items[0].description, "According to Di Marzio , Milan...");
});

Deno.test("Atom(유튜브): 링크·설명", () => {
  const [v] = parseFeed(ATOM);
  assertEquals(v.url, "https://www.youtube.com/watch?v=abc");
  assertEquals(v.description, "Novità sul Milan");
});

Deno.test("공식 사이트 목록: 날짜 있는 기사만, 같은 주소는 긴 제목으로", () => {
  const items = parseOfficialList(OFFICIAL);
  assertEquals(items.map((i) => i.title), ["Pulisic is the MVP from AC Milan vs Frosinone", "Training session"]);
  assertEquals(items[0].publishedAt, "2026-11-23T12:00:00.000Z");
});

Deno.test("밀란 언급 거르기", () => {
  const [a, b] = parseFeed(RSS);
  assertEquals(mentionsMilan(a), true);
  assertEquals(mentionsMilan(b), false);
});

Deno.test("주소 정규화: 추적 파라미터·끝 슬래시 제거", () => {
  assertEquals(normalizeUrl("https://ex.com/a?utm_source=rss&id=3#top"), "https://ex.com/a?id=3");
  assertEquals(normalizeUrl("https://ex.com/b/"), "https://ex.com/b");
});

const REPORTERS: Reporter[] = [
  { name: "Gianluca Di Marzio", tier: 1, aliases: ["Di Marzio"] },
  { name: "Fabrizio Romano", tier: 2, aliases: ["Romano"] },
  { name: "Nicolò Schira", tier: 3, aliases: ["Schira"] },
];

function cur(p: Partial<Curated>): Curated {
  return { id: 0, is_milan: true, summary_ko: "a", topics: [], cited_reporter: null, is_official_announcement: false,
    is_speculation: false, importance: 3, story_key: "k", ...p };
}

Deno.test("기자 찾기: 악센트·별칭", () => {
  assertEquals(reporterTier("Nicolo Schira", REPORTERS)?.tier, 3);
  assertEquals(reporterTier("according to Di Marzio (Sky)", REPORTERS)?.name, "Gianluca Di Marzio");
  assertEquals(reporterTier("Corriere", REPORTERS), null);
});

Deno.test("신뢰도 규칙", () => {
  assertEquals(credibilityOf({ tier: 0 }, cur({}), REPORTERS).credibility, "official");
  assertEquals(credibilityOf({ tier: null }, cur({ is_official_announcement: true }), REPORTERS).credibility, "official");
  assertEquals(credibilityOf({ tier: null }, cur({ cited_reporter: "Di Marzio", is_speculation: true }), REPORTERS).credibility, "reliable");
  assertEquals(credibilityOf({ tier: null }, cur({ cited_reporter: "Schira" }), REPORTERS).credibility, "rumor");
  assertEquals(credibilityOf({ tier: null }, cur({ is_speculation: true }), REPORTERS).credibility, "rumor");
  assertEquals(credibilityOf({ tier: null }, cur({}), REPORTERS).credibility, "reliable");
});

Deno.test("대표 기사 고르기: 신뢰도 > 티어 > 먼저", () => {
  const off = { credibility: "official" as const, tier: 0, published_at: "2026-11-26T10:00:00Z" };
  const t1 = { credibility: "reliable" as const, tier: 1, published_at: "2026-11-26T08:00:00Z" };
  const t2 = { credibility: "reliable" as const, tier: 2, published_at: "2026-11-26T07:00:00Z" };
  assertEquals(betterThan(off, t1), true);
  assertEquals(betterThan(t1, t2), true);
  assertEquals(betterThan(t2, t1), false);
});

Deno.test("Gemini 응답 정리: 3줄·허용 주제·중요도 범위·키 형식", () => {
  const c = sanitizeCurated(cur({ summary_ko: "1\n2\n3\n4", topics: ["transfer", "gossip"], importance: 9, story_key: "Transfer In: Endrick!" }));
  assertEquals(c.summary_ko, "1\n2\n3");
  assertEquals(c.topics, ["transfer"]);
  assertEquals(c.importance, 5);
  assertEquals(c.story_key, "transfer-in:-endrick-");
});

Deno.test("선수 태그: 전체 이름 또는 4글자 이상 성", () => {
  const players = [{ id: 1, name: "Rafael Leão" }, { id: 2, name: "Luka Modrić" }, { id: 3, name: "Ian Su" }];
  const item = { title: "Leao and Modric back", url: "", publishedAt: "", description: "su" };
  assertEquals(mentionedPlayers(item, players), [1, 2]);
});

Deno.test("본문 추출: JSON-LD articleBody 우선, 없으면 <article> 문단", async () => {
  const { extractArticleText } = await import("./lib.ts");
  const body = "Il Milan sta valutando Endrick. ".repeat(10);
  const ld = `<script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","articleBody":"${body}"}]}</script><p>altro</p>`;
  assertEquals(extractArticleText(ld).startsWith("Il Milan sta valutando Endrick."), true);
  const html = `<nav><p>menu menu menu menu menu menu menu menu menu menu</p></nav><article><p>${"Modric resterà fuori per tre settimane secondo lo staff. ".repeat(3)}</p>
    <p>Accetta i cookie per continuare a leggere questo articolo completo.</p><p>${"Jashari partirà titolare contro l'Olympiacos in Europa League. ".repeat(2)}</p></article>`;
  const t = extractArticleText(html);
  assertEquals(t.includes("Modric resterà fuori"), true);
  assertEquals(t.includes("Jashari partirà titolare"), true);
  assertEquals(t.includes("cookie"), false);
  assertEquals(t.includes("menu"), false);
  assertEquals(extractArticleText(html, 50).length, 50);
});

Deno.test("summaryLines: 한 줄로 붙은 요약은 문장 끝에서 나눈다", () => {
  assertEquals(summaryLines("A가 이적했다. B는 남는다.  C는 다음 주다."), ["A가 이적했다.", "B는 남는다.", "C는 다음 주다."]);
  assertEquals(summaryLines("첫 줄이다.\n둘째  줄이다.\n\n셋째 줄이다."), ["첫 줄이다.", "둘째 줄이다.", "셋째 줄이다."]);
  assertEquals(summaryLines("1.5골을 넣었다. 끝이다."), ["1.5골을 넣었다.", "끝이다."]);
});

Deno.test("formationLines: 골키퍼 빼고 10명인 포메이션만", () => {
  assertEquals(formationLines("4-2-3-1"), [4, 2, 3, 1]);
  assertEquals(formationLines("3-5-2 flat"), [3, 5, 2]);
  assertEquals(formationLines("4-4-1"), null);
  assertEquals(formationLines("없음"), null);
});

Deno.test("lineupSlots: 골키퍼 아래 가운데, 줄 안에서는 첫 선수가 오른쪽", () => {
  const names = ["GK", "RB", "CB1", "CB2", "LB", "M1", "M2", "RW", "AM", "LW", "ST"];
  const s = lineupSlots("4-2-3-1", names)!;
  assertEquals(s.length, 11);
  assertEquals(s[0], { name: "GK", x: 50, y: 88 });
  assertEquals(s[1].x > s[4].x, true);          // 라이트백이 레프트백보다 오른쪽
  assertEquals(s[10], { name: "ST", x: 50, y: 14 }); // 원톱은 맨 위 가운데
  assertEquals(lineupSlots("4-4-2", names.slice(0, 10)), null);
});

Deno.test("matchSquadName: 성·전체 이름·악센트 무시", () => {
  const squad = [{ id: 1, name: "Strahinja Pavlović" }, { id: 2, name: "Koni De Winter" }, { id: 3, name: "Gonçalo Ramos" }];
  assertEquals(matchSquadName("Pavlovic", squad), 1);
  assertEquals(matchSquadName("De Winter", squad), 2);
  assertEquals(matchSquadName("Goncalo Ramos", squad), 3);
  assertEquals(matchSquadName("Leão", squad), null);
});

Deno.test("sanitizeCurated: 결장 정보는 형식이 맞는 것만, 날짜는 YYYY-MM-DD만", () => {
  const base = { id: 0, is_milan: true, summary_ko: "a다.", topics: [], cited_reporter: null, is_official_announcement: false,
    is_speculation: false, importance: 3, story_key: "injury:x" };
  const k = sanitizeCurated({ ...base, absences: [
    { player: "Gabbia", kind: "injury", status: "out", reason: "hamstring strain", return_date: "2027-01-10" },
    { player: "Leão", kind: "injury", status: "out", reason: "knock", return_date: "next week" },
    { player: "", kind: "injury", status: "out", reason: "x", return_date: null },
    { player: "Rabiot", kind: "transfer" as "injury", status: "out", reason: "x", return_date: null },
  ] });
  assertEquals(k.absences?.map((a) => [a.player, a.return_date]), [["Gabbia", "2027-01-10"], ["Leão", null]]);
});

Deno.test("자체 기사는 매체 대표 기자로, 인용 출처가 있으면 그대로", () => {
  const src = { house_reporter: "Antonio Vitiello" };
  assertEquals(withHouseReporter({ cited_reporter: null }, src).cited_reporter, "Antonio Vitiello");
  assertEquals(withHouseReporter({ cited_reporter: "Bild" }, src).cited_reporter, "Bild");
  assertEquals(withHouseReporter({ cited_reporter: null }, { house_reporter: null }).cited_reporter, null);
});

Deno.test("평점·기록 정리: 매체 이름 통일, 점수 0.5 단위, 상대 기록·빈 값 제외", () => {
  const c = sanitizeCurated({
    id: 1, is_milan: true, summary_ko: "a", topics: [], cited_reporter: null, is_official_announcement: false, is_speculation: false,
    importance: 3, story_key: "result:x",
    ratings: [{ outlet: "GdS", player: "Pulisic", score: 7.25 }, { outlet: "Corriere dello Sport", player: "", score: 6 }, { outlet: "Tuttosport", player: "Maignan", score: 11 }],
    stats: [{ scope: "team", player: "x", label_ko: "뛴 거리", value: "112.4km", period: "last_match" }, { scope: "player", player: "Rabiot", label_ko: "", value: "3", period: "season" }],
  } as Curated);
  assertEquals(c.ratings, [{ outlet: "Gazzetta dello Sport", player: "Pulisic", score: 7.5 }]);
  assertEquals(c.stats, [{ scope: "team", player: null, label_ko: "뛴 거리", value: "112.4km", period: "last_match" }]);
});

Deno.test("기록 거르기: 이미 있는 집계는 버리고, 새 수치·의미 붙은 기록은 남김", () => {
  assertEquals(usefulStat({ label_ko: "시즌 승리", value: "11승" }), false);
  assertEquals(usefulStat({ label_ko: "시즌 득점", value: "6골" }), false);
  assertEquals(usefulStat({ label_ko: "리그 연승", value: "4연승" }), false);
  assertEquals(usefulStat({ label_ko: "원정 연승", value: "4연승 (2025년 4월 이후 처음)" }), true);
  assertEquals(usefulStat({ label_ko: "뛴 거리", value: "112.4km" }), true);
  assertEquals(usefulStat({ label_ko: "기대 득점", value: "1.11" }), true);
  assertEquals(usefulStat({ label_ko: "점유율", value: "52%" }), true);
  assertEquals(usefulStat({ label_ko: "득점 빈도", value: "343분당 1골" }), true);
});

Deno.test("칼럼은 중요도 2 이하·공식 아님·대표 기자 안 붙임", () => {
  const raw = {
    id: 0, is_milan: true, summary_ko: "a\nb\nc", topics: ["official", "transfer"], cited_reporter: null,
    is_official_announcement: true, is_speculation: false, importance: 5, story_key: "club:krosche-plans",
  } as unknown as Curated;
  const src = { house_reporter: "Antonio Vitiello" };
  const col = curate(raw, src, { url: "https://www.milannews.it/editoriale/galli-benvenuto-markus-krosche-mancato-638395", title: "L'anticipo di Galli - Benvenuto Markus Krosche" });
  assertEquals([col.importance, col.is_official_announcement, col.topics, col.cited_reporter], [2, false, ["transfer"], null]);
  const news = curate(raw, src, { url: "https://www.milannews.it/news/krosche-ufficiale-123", title: "Krosche, è ufficiale" });
  assertEquals([news.importance, news.cited_reporter], [5, "Antonio Vitiello"]);
});

Deno.test("기사에 적힌 밀란 포메이션을 그대로 읽음", () => {
  assertEquals(statedFormation("PROBABILE FORMAZIONE MILAN (4-4-1-1) 16 Maignan 34 Gila"), "4-4-1-1");
  assertEquals(statedFormation("Parma (3-5-2): Suzuki; ... Milan (3 - 4 - 2 - 1): Maignan"), "3-4-2-1");
  assertEquals(statedFormation("Milan (2026-27) season"), null);
  assertEquals(statedFormation("nessun modulo"), null);
});

Deno.test("Sky 예상 라인업: 밀란 블록의 포메이션과 선발 11명", () => {
  const p = (n: number, name: string) =>
    `<td><div class="ftbl__match-formation-player"><span class="x ftbl__match-formation-player--jerseyNum">${n}</span><a class="x ftbl__match-formation-player--name" href="#">${name}</a></div></td>`;
  const home = ["Maignan M.", "Gila M.", "De Winter K.", "Pavlovic S.", "Moreira D.", "Musah Y.", "Jashari A.", "Diawara M.", "Pulisic C.", "Rabiot A.", "Ramos G."];
  const away = Array.from({ length: 11 }, (_, i) => `Parma${i} X.`);
  const html = `<div id="monza-como" data-intersect="true" class="ftbl__predicted-lineups-hp">other</div>` +
    `<div id="milan-parma" data-intersect="true" class="ftbl__predicted-lineups-hp">` +
    `<span class="a ftbl__formation-home">3-4-2-1</span><span class="b ftbl__formation-away">3-5-2</span>` +
    `<table><tbody><tr><td>Titolari</td></tr>` +
    `<tr class="ftbl__report-tabs-panel__col" data-panel-left="true">${home.map((n, i) => p(i + 1, n)).join("")}</tr>` +
    `<tr class="ftbl__report-tabs-panel__col" data-panel-right="true">${away.map((n, i) => p(i + 1, n)).join("")}</tr></tbody></table></div>`;
  const s = parseSkyPredicted(html)!;
  assertEquals([s.match, s.home, s.formation, s.players.length], ["milan-parma", true, "3-4-2-1", 11]);
  assertEquals(s.players[2], { shirt: 3, name: "De Winter" });
  assertEquals(parseSkyPredicted(html, "inter"), null);
});
