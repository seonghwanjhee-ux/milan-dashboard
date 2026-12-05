// 뉴스 수집의 순수 로직 (네트워크·DB 없음 → lib_test.ts로 테스트)
import { XMLParser } from "npm:fast-xml-parser@5.11.2";

export type Source = {
  id: number; name: string; feed_url: string; kind: "rss" | "youtube" | "official_html";
  tier: number | null; milan_filter: boolean; credibility: Credibility;
  /** 자체 취재 기사의 기자 (예: MilanNews.it → Antonio Vitiello). 기사에 인용 출처가 없으면 이 기자로 본다 */
  house_reporter?: string | null;
};

/** 인용 출처가 없는 자체 기사는 그 매체의 대표 기자 기사로 (다른 매체 발언을 옮긴 기사는 그 출처 그대로) */
export function withHouseReporter<T extends { cited_reporter: string | null }>(k: T, source: Pick<Source, "house_reporter">): T {
  return !k.cited_reporter && source.house_reporter ? { ...k, cited_reporter: source.house_reporter } : k;
}
/** 칼럼·사설·의견 글 (예: MilanNews.it /editoriale/ "L'anticipo di Galli") — 새 소식이 아니다 */
const OPINION_URL = /\/(editoriale|editoriali|editorial|editorials|opinion|opinioni|opinions|rubrica|rubriche|column|columns|commento)\//i;
const OPINION_TITLE = /^(l'anticipo di|editoriale|il commento|l'opinione|la rubrica|il punto di|opinion|column)\b/i;
export function isOpinion(item: { url: string; title: string }): boolean {
  let path = "";
  try { path = new URL(item.url).pathname; } catch { /* 주소가 이상하면 제목만 본다 */ }
  return OPINION_URL.test(path) || OPINION_TITLE.test(item.title.trim());
}

/**
 * 기사에 숫자로 적힌 밀란 포메이션 (예: "PROBABILE FORMAZIONE MILAN (4-4-1-1)", "Milan (3-4-2-1):").
 * Gemini가 평소 포메이션으로 바꿔 쓰는 일이 있어서, 적혀 있으면 이 값을 쓴다. 숫자 합이 10이 아니면 무시.
 */
export function statedFormation(text: string): string | null {
  for (const m of text.matchAll(/\bmilan\s*\(\s*(\d(?:\s*-\s*\d){2,4})\s*\)/gi)) {
    const f = m[1].replace(/\s+/g, "");
    if (f.split("-").reduce((s, x) => s + Number(x), 0) === 10) return f;
  }
  return null;
}

/**
 * Gemini 결과 정리 + 코드 규칙: 칼럼은 중요도 2 이하·공식 아님, 칼럼에는 매체 대표 기자를 붙이지 않는다(쓴 사람이 다를 수 있어서).
 */
export function curate(raw: Curated, source: Pick<Source, "house_reporter">, item: { url: string; title: string; body?: string; description?: string }): Curated {
  let k = sanitizeCurated(raw);
  const stated = k.lineup ? statedFormation(`${item.title}\n${item.body || item.description || ""}`) : null;
  if (k.lineup && stated && stated !== k.lineup.formation) k = { ...k, lineup: { ...k.lineup, formation: stated } };
  if (!isOpinion(item)) return withHouseReporter(k, source);
  return { ...k, importance: Math.min(k.importance, 2), is_official_announcement: false, topics: k.topics.filter((t) => t !== "official") };
}
export type Credibility = "official" | "reliable" | "rumor";
/** body: 원문 페이지에서 뽑은 본문 (요약 재료로만 쓰고 저장하지 않음) */
export type FeedItem = { title: string; url: string; publishedAt: string; description: string; body?: string };
export type Reporter = { name: string; tier: number; aliases: string[] };

/** Gemini가 기사마다 돌려주는 값 */
export type Curated = {
  id: number;
  is_milan: boolean;
  summary_ko: string;
  topics: string[];
  cited_reporter: string | null;
  is_official_announcement: boolean;
  is_speculation: boolean;
  importance: number;
  story_key: string;
  /** 기사에 밀란 선발 11명(예상·발표)이 다 나올 때만. is_official = 구단이 발표한 실제 선발 */
  lineup?: { formation: string; players: string[]; is_official?: boolean } | null;
  /** 기사에 사실로 나온 밀란 선수 부상·징계·복귀 */
  absences?: NewsAbsence[] | null;
  /** 언론 평점 (pagelle): 매체별 밀란 선수 경기 평점 */
  ratings?: NewsRating[] | null;
  /** 기사에 사실로 나온 숫자 기록 (뛴 거리, 점유율, 옵타 기록 등) */
  stats?: NewsStat[] | null;
};

export type NewsRating = { outlet: string; player: string; score: number };
export type NewsStat = { scope: "team" | "player"; player: string | null; label_ko: string; value: string; period: "last_match" | "season" };

/**
 * 사이트에 이미 있는 집계(승·무·패, 골·도움 수, 연승, 득실 합계 등)는 버린다 — 모델이 규칙을 자주 어겨서 코드로 거른다.
 * 남기는 것: 결과표에 없는 수치(뛴 거리·xG·패스·경합…), 또는 "처음/최다/이후"처럼 의미를 붙인 기록.
 */
const USEFUL_STAT = /분당|거리|km|스프린트|속도|기대|xg|빅 ?찬스|패스|크로스|경합|태클|선방|드리블|압박|가로채|볼 ?회수|터치|처음|최초|최다|최소|이후|만에|역대/i;
const OBVIOUS_STAT = /득점|도움|골|승리|승$|승점|무승부|무$|패배|패$|실점|연승|무패|순위|경기 수|출전|출장/;
export function usefulStat(x: { label_ko: string; value: string }): boolean {
  const t = `${x.label_ko} ${x.value}`;
  if (USEFUL_STAT.test(t)) return true;
  return !OBVIOUS_STAT.test(x.label_ko);
}

/** 매체 이름 표기 통일 (같은 신문이 여러 이름으로 나와서) */
export function normalizeOutlet(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("gazzetta") || n === "gds") return "Gazzetta dello Sport";
  if (n.includes("corriere dello sport") || n === "cds" || n.includes("corsport")) return "Corriere dello Sport";
  if (n.includes("tuttosport")) return "Tuttosport";
  if (n.includes("corriere della sera")) return "Corriere della Sera";
  if (n.includes("milannews")) return "MilanNews.it";
  if (n.includes("sempremilan")) return "SempreMilan";
  if (n.includes("calciomercato.com")) return "Calciomercato.com";
  if (n.includes("football italia")) return "Football Italia";
  return name.trim().slice(0, 40);
}

export type NewsAbsence = { player: string; kind: "injury" | "suspension"; status: "out" | "back"; reason: string; return_date: string | null };

export const TOPICS = ["transfer", "injury", "match", "interview", "official", "other"] as const;
const MILAN = /\bmilan\b|rossoneri|milanello|\bac\s?milan\b/i;

// ---------------- 피드 파싱 ----------------

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", textNodeName: "#text" });

function asArray<T>(x: T | T[] | undefined): T[] {
  return x == null ? [] : Array.isArray(x) ? x : [x];
}

function textOf(x: unknown): string {
  if (x == null) return "";
  if (typeof x === "string" || typeof x === "number") return String(x);
  if (typeof x === "object" && "#text" in (x as Record<string, unknown>)) return String((x as Record<string, unknown>)["#text"]);
  return "";
}

export function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#8217;|&#039;|&apos;/g, "'").replace(/&#8220;|&#8221;/g, '"').replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ").trim();
}

function isoDate(s: string): string | null {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** RSS 2.0 또는 Atom(유튜브 포함) */
export function parseFeed(body: string): FeedItem[] {
  const doc = xml.parse(body);
  const out: FeedItem[] = [];
  for (const it of asArray(doc?.rss?.channel?.item)) {
    const publishedAt = isoDate(textOf(it.pubDate));
    const url = textOf(it.link).trim();
    if (!publishedAt || !url) continue;
    out.push({ title: stripHtml(textOf(it.title)), url, publishedAt, description: stripHtml(textOf(it.description)) });
  }
  for (const e of asArray(doc?.feed?.entry)) {
    const link = asArray(e.link).find((l: Record<string, string>) => !l["@rel"] || l["@rel"] === "alternate");
    const publishedAt = isoDate(textOf(e.published) || textOf(e.updated));
    const url = link?.["@href"] ?? "";
    if (!publishedAt || !url) continue;
    const desc = textOf(e["media:group"]?.["media:description"]) || textOf(e.summary);
    out.push({ title: stripHtml(textOf(e.title)), url, publishedAt, description: stripHtml(desc) });
  }
  return out;
}

/** acmilan.com 최신 뉴스 목록. 기사 주소에 날짜가 있다: /en/news/articles/<분류>/<YYYY-MM-DD>/<slug> */
export function parseOfficialList(html: string, base = "https://www.acmilan.com"): FeedItem[] {
  // 같은 기사로 링크가 여러 개(이미지·제목) 걸리므로, 링크 글자가 있는 쪽을 제목으로 쓴다
  const seen = new Map<string, FeedItem & { fromText: boolean }>();
  const re = /<a[^>]+href="(\/en\/news\/articles\/[^"\/]+\/(\d{4}-\d{2}-\d{2})\/([^"#?]+))"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of html.matchAll(re)) {
    const [, path, day, slug, inner] = m;
    const url = base + path;
    const text = stripHtml(inner);
    const fromText = text.length > 8;
    const title = fromText ? text : slug.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    const prev = seen.get(url);
    if (!prev || (fromText && (!prev.fromText || title.length > prev.title.length))) {
      seen.set(url, { title, url, publishedAt: `${day}T12:00:00.000Z`, description: "", fromText });
    }
  }
  return [...seen.values()].map(({ fromText: _, ...item }) => item);
}

/**
 * 기사 페이지에서 본문 텍스트만 뽑는다 (요약 재료로만 쓰고 저장하지 않음).
 * 1순위 JSON-LD articleBody, 2순위 <article> 안의 문단, 3순위 페이지의 긴 문단들, 마지막으로 og:description.
 */
export function extractArticleText(html: string, maxChars = 3500): string {
  const clip = (s: string) => s.length > maxChars ? s.slice(0, maxChars) : s;

  for (const m of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const found = findArticleBody(JSON.parse(m[1]));
      if (found && found.length > 200) return clip(stripHtml(found));
    } catch { /* 깨진 JSON-LD는 건너뜀 */ }
  }

  const cleaned = html.replace(/<(script|style|noscript|aside|nav|footer|header|form|figure)[\s\S]*?<\/\1>/gi, " ");
  const scope = cleaned.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? cleaned;
  const paras = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => stripHtml(m[1]))
    .filter((t) => t.length >= 40 && !/cookie|newsletter|subscribe|iscriviti|privacy|©/i.test(t));
  const body = paras.join("\n");
  if (body.length > 200) return clip(body);

  const og = html.match(/<meta[^>]+(?:property|name)="(?:og:description|description)"[^>]+content="([^"]*)"/i)?.[1];
  return clip(stripHtml(og ?? body));
}

function findArticleBody(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) { const f = findArticleBody(n); if (f) return f; }
    return null;
  }
  const o = node as Record<string, unknown>;
  if (typeof o.articleBody === "string") return o.articleBody;
  for (const k of ["@graph", "mainEntity", "mainEntityOfPage"]) {
    const f = findArticleBody(o[k]); if (f) return f;
  }
  return null;
}

export function mentionsMilan(item: FeedItem): boolean {
  return MILAN.test(`${item.title} ${item.description}`);
}

/** 추적용 파라미터·끝 슬래시를 지운 주소 */
export function normalizeUrl(u: string): string {
  try {
    const url = new URL(u);
    for (const k of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$|amp$)/.test(k)) url.searchParams.delete(k);
    }
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return u.trim();
  }
}

export async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------- 신뢰도·묶기 ----------------

function norm(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** 기사에 인용된 이름을 기자 티어표에서 찾는다 */
export function reporterTier(cited: string | null, reporters: Reporter[]): { name: string; tier: number } | null {
  if (!cited) return null;
  const c = ` ${norm(cited)} `;
  for (const r of reporters) {
    for (const alias of [r.name, ...r.aliases]) {
      const a = norm(alias);
      if (a && c.includes(` ${a} `)) return { name: r.name, tier: Number(r.tier) };
    }
  }
  return null;
}

/**
 * 신뢰도 규칙
 *  1. 공식 소스(티어 0) 또는 구단 공식 발표를 다룬 기사 → 공식
 *  2. 인용 기자가 티어표에 있으면 → 0~2티어 유력, 3티어 루머
 *  3. 소스 티어가 정해져 있으면 그에 따름
 *  4. 그 밖에는 추측성이면 루머, 아니면 유력 (경기 결과·인터뷰 인용 등)
 */
export function credibilityOf(source: Pick<Source, "tier">, c: Curated, reporters: Reporter[]): { credibility: Credibility; tier: number | null } {
  if (source.tier === 0 || c.is_official_announcement) return { credibility: "official", tier: 0 };
  const r = reporterTier(c.cited_reporter, reporters);
  if (r) return { credibility: r.tier <= 2 ? "reliable" : "rumor", tier: r.tier };
  if (source.tier != null) return { credibility: source.tier <= 2 ? "reliable" : "rumor", tier: source.tier };
  return { credibility: c.is_speculation ? "rumor" : "reliable", tier: null };
}

const CRED_RANK: Record<Credibility, number> = { official: 0, reliable: 1, rumor: 2 };

/** 같은 소식 중 어느 기사를 대표로 보여줄지: 신뢰도 → 티어 → 먼저 나온 기사 */
export function betterThan(
  a: { credibility: Credibility; tier: number | null; published_at: string },
  b: { credibility: Credibility; tier: number | null; published_at: string },
): boolean {
  if (CRED_RANK[a.credibility] !== CRED_RANK[b.credibility]) return CRED_RANK[a.credibility] < CRED_RANK[b.credibility];
  const ta = a.tier ?? 9, tb = b.tier ?? 9;
  if (ta !== tb) return ta < tb;
  return a.published_at < b.published_at;
}

/**
 * 요약을 문장 단위 줄로. 모델이 줄바꿈 없이 한 줄로 붙여 보내는 때가 있어서
 * 그럴 땐 "~다." 문장 끝에서 나눈다. 연속 공백도 하나로 줄인다.
 */
export function summaryLines(text: string): string[] {
  const lines = text.trim().split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (lines.length !== 1) return lines;
  return lines[0].split(/(?<=[다요]\.)\s+/).map((l) => l.trim()).filter(Boolean);
}

// ---------------- 예상 라인업 ----------------

/** "3-5-2 flat" → [3, 5, 2]. 골키퍼 빼고 10명이 아니면 null */
export function formationLines(formation: string): number[] | null {
  const nums = (formation.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0 && n <= 6);
  return nums.length >= 2 && nums.reduce((a, b) => a + b, 0) === 10 ? nums : null;
}

export type Slot = { name: string; x: number; y: number };

/**
 * 포메이션과 11명(골키퍼부터, 줄 안에서는 오른쪽→왼쪽) → 경기장 좌표(%).
 * y 0 = 상대 골문 쪽, 100 = 우리 골문 쪽. x 0 = 왼쪽, 100 = 오른쪽 (공격 방향을 위로 놓고 볼 때).
 */
export function lineupSlots(formation: string, names: string[]): Slot[] | null {
  const lines = formationLines(formation);
  if (!lines || names.length !== 11) return null;
  const slots: Slot[] = [{ name: names[0], x: 50, y: 88 }];
  let i = 1;
  lines.forEach((count, li) => {
    const y = lines.length === 1 ? 40 : Math.round(70 - (li * 56) / (lines.length - 1));
    for (let j = 0; j < count; j++) {
      slots.push({ name: names[i++], x: Math.round(100 - ((j + 1) * 100) / (count + 1)), y });
    }
  });
  return slots;
}

/** 기사 속 이름(보통 성) → 1군 선수 ID. 성·전체 이름·이름 끝부분이 맞으면 */
export function matchSquadName(name: string, players: { id: number; name: string }[]): number | null {
  const n = norm(name);
  if (!n) return null;
  const hit = players.find((p) => norm(p.name) === n)
    ?? players.find((p) => norm(p.name).endsWith(` ${n}`))
    ?? players.find((p) => n.length >= 4 && norm(p.name).split(" ").includes(n));
  return hit?.id ?? null;
}

export function sanitizeCurated(c: Curated): Curated {
  const key = (c.story_key || "").toLowerCase().replace(/[^a-z0-9:_-]+/g, "-").replace(/-+/g, "-").slice(0, 80);
  return {
    ...c,
    summary_ko: summaryLines(c.summary_ko || "").slice(0, 3).join("\n"),
    topics: [...new Set((c.topics || []).filter((t) => (TOPICS as readonly string[]).includes(t)))],
    importance: Math.min(5, Math.max(1, Math.round(Number(c.importance) || 1))),
    story_key: key || `item-${c.id}`,
    cited_reporter: c.cited_reporter?.trim() || null,
    lineup: c.lineup && formationLines(c.lineup.formation ?? "") && (c.lineup.players ?? []).filter(Boolean).length === 11
      ? { formation: (c.lineup.formation.match(/\d+(-\d+)+/) ?? [c.lineup.formation])[0], players: c.lineup.players.map((p) => p.trim()),
          is_official: c.lineup.is_official === true }
      : null,
    ratings: (c.ratings ?? []).filter((r) => r && r.player?.trim() && r.outlet?.trim() && Number(r.score) >= 1 && Number(r.score) <= 10)
      .slice(0, 40).map((r) => ({ outlet: normalizeOutlet(r.outlet), player: r.player.trim(), score: Math.round(Number(r.score) * 2) / 2 })),
    stats: (c.stats ?? []).filter((x) => x && x.label_ko?.trim() && x.value?.trim() && ["team", "player"].includes(x.scope) && usefulStat(x))
      .slice(0, 8).map((x) => ({
        scope: x.scope, player: x.scope === "player" ? x.player?.trim() || null : null,
        label_ko: x.label_ko.trim().slice(0, 40), value: x.value.trim().slice(0, 40), period: x.period === "season" ? "season" : "last_match",
      })),
    absences: (c.absences ?? []).filter((a) => a && a.player?.trim() && ["injury", "suspension"].includes(a.kind) && ["out", "back"].includes(a.status))
      .slice(0, 8).map((a) => ({
        player: a.player.trim(), kind: a.kind, status: a.status, reason: (a.reason || "unknown").trim().slice(0, 80),
        return_date: /^\d{4}-\d{2}-\d{2}$/.test(a.return_date ?? "") ? a.return_date : null,
      })),
  };
}

/** 기사 제목·소개에 나온 1군 선수 (성 또는 전체 이름) */
export function mentionedPlayers(item: FeedItem, players: { id: number; name: string }[]): number[] {
  const text = ` ${norm(`${item.title} ${item.description}`)} `;
  return players.filter((p) => {
    const full = norm(p.name);
    const last = full.split(" ").at(-1) ?? "";
    return text.includes(` ${full} `) || (last.length >= 4 && text.includes(` ${last} `));
  }).map((p) => p.id);
}

// ---------------- Gemini 요청 ----------------

export const CURATION_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      id: { type: "integer" },
      is_milan: { type: "boolean" },
      summary_ko: { type: "string" },
      topics: { type: "array", items: { type: "string", enum: [...TOPICS] } },
      cited_reporter: { type: "string", nullable: true },
      is_official_announcement: { type: "boolean" },
      is_speculation: { type: "boolean" },
      importance: { type: "integer" },
      story_key: { type: "string" },
      lineup: {
        type: "object", nullable: true,
        properties: { formation: { type: "string" }, players: { type: "array", items: { type: "string" } }, is_official: { type: "boolean" } },
        required: ["formation", "players", "is_official"],
      },
      ratings: {
        type: "array", nullable: true,
        items: {
          type: "object",
          properties: { outlet: { type: "string" }, player: { type: "string" }, score: { type: "number" } },
          required: ["outlet", "player", "score"],
        },
      },
      stats: {
        type: "array", nullable: true,
        items: {
          type: "object",
          properties: {
            scope: { type: "string", enum: ["team", "player"] }, player: { type: "string", nullable: true },
            label_ko: { type: "string" }, value: { type: "string" }, period: { type: "string", enum: ["last_match", "season"] },
          },
          required: ["scope", "player", "label_ko", "value", "period"],
        },
      },
      absences: {
        type: "array", nullable: true,
        items: {
          type: "object",
          properties: {
            player: { type: "string" }, kind: { type: "string", enum: ["injury", "suspension"] },
            status: { type: "string", enum: ["out", "back"] }, reason: { type: "string" },
            return_date: { type: "string", nullable: true },
          },
          required: ["player", "kind", "status", "reason", "return_date"],
        },
      },
    },
    required: ["id", "is_milan", "summary_ko", "topics", "cited_reporter", "is_official_announcement", "is_speculation", "importance", "story_key"],
  },
};

/**
 * 한국어 이름 표기 (한국 중계·커뮤니티에서 흔히 쓰는 것). 모델이 처음 보는 이름을 소리 나는 대로
 * 잘못 옮기는 일(Musah → "무사발", Camarda → "카르마르다")을 막는다. 1군이 바뀌면 여기에 더한다.
 */
export const NAME_KO: Record<string, string> = {
  Amorim: "아모림", Maignan: "메냥", Terracciano: "테라치아노", Torriani: "토리아니",
  "Estupiñán": "에스투피냔", "De Winter": "더 빈터", Tomori: "토모리", "Pavlović": "파블로비치",
  Bartesaghi: "바르테사기", Gila: "길라", Vladimirov: "블라디미로프", Gabbia: "가비아", Diawara: "디아와라",
  Jashari: "자샤리", "Modrić": "모드리치", Rabiot: "라비오", Musah: "무사", "Loftus-Cheek": "로프터스치크",
  Bondo: "본도", Saelemaekers: "살레마커스", Pulisic: "풀리시치", Chukwueze: "추쿠에제",
  Hutchinson: "허친슨", Ramos: "곤살루 하무스", Moreira: "모레이라", Camarda: "카마르다",
  Comotto: "코모토", "Alphadjo Cisse": "알파조 시세", Cisse: "시세", "Leão": "레앙", Cardinale: "카디날레", Furlani: "푸를라니", Tare: "타레",
  Milanello: "밀라넬로", "San Siro": "산 시로", Rossoneri: "로소네리",
};

export function buildPrompt(items: { id: number; source: string; item: FeedItem }[], recentKeys: { key: string; title: string }[],
  context = ""): string {
  const rules = `너는 한국 AC밀란 팬을 위한 뉴스 편집자다. 아래 기사들을 하나씩 따로 판단해 JSON 배열로만 답한다.

가장 중요한 규칙: 각 기사는 그 기사의 제목과 본문에 있는 내용만으로 요약한다. 다른 기사의 내용(상대 팀, 숫자, 선수)을 섞지 않는다.
경기 상대·날짜는 기사에 나온 것만 쓰고, 기사에 "tomorrow", "this weekend", "next game"처럼만 나오면 아래 "현재 상황"의 일정으로 어느 경기인지 판단한다.
기사에 있는 핵심 숫자(골·도움 수, 금액, 계약 기간, 경기 수 등)는 빠뜨리지 않는다.

필드 규칙:
- is_milan: AC밀란 1군(남자팀)에 관한 기사면 true. 인테르(Inter Milan) 기사, 밀란이 스치듯 언급만 된 기사는 false.
- summary_ko: 한국 팬이 원문을 안 읽어도 내용을 알 수 있는 한국어 요약. 줄바꿈으로 구분한 정확히 3줄, 한 줄은 한 문장(40~80자).
  1줄: 이 기사가 "새로" 전하는 핵심 사실 (누가, 무엇을, 언제).
    이미 알려진 일을 새 소식처럼 첫 줄에 쓰지 않는다: 아래 "최근 story_key"에 이미 있는 사건(예: club:krosche-appointment = 크뢰셰 선임)은
    이미 보도된 것이다. 기사가 그 사건으로 시작하더라도 1줄에 다시 쓰지 말고, 이번 기사에서 처음 나온 내용으로 1줄을 시작한다.
    후속·분석·인터뷰 기사면 1줄에는 이번 기사에서 새로 나온 내용(역할, 계획, 요구, 발언, 다음 단계)을 쓰고, 배경은 필요할 때 3줄에 짧게.
  2줄: 기사에 나온 구체적 정보 — 이름, 금액, 계약 기간, 부상 부위와 복귀 시점, 예상 라인업·포메이션, 발언의 요지, 협상 단계 등 숫자와 고유명사를 넣는다.
  3줄: 맥락이나 영향, 다음 일정 (기사에 있는 범위에서).
  독자는 한국 팬이므로 "국내"라는 말 대신 "이탈리아"처럼 나라를 밝힌다.
  금액은 정확히 옮긴다: m = 백만, bn = 10억. 예) €70m → 7,000만 유로, €1.5m → 150만 유로, €40m → 4,000만 유로, €1.2bn → 12억 유로, 70 milioni → 7,000만 유로. 단위가 헷갈리면 원문 표기(€70m)를 그대로 쓴다.
  금지: 제목을 그대로 되풀이하는 문장, "경기를 치른다"·"관심을 보이고 있다"처럼 내용 없는 일반론, 기사에 없는 추측, 원문 문장을 길게 그대로 옮기기(직접 인용은 짧게).
  본문이 거의 없어 정보가 정말 부족하면 아는 만큼만 1~2줄로 쓰고 importance를 낮춘다.
  문장 끝은 "~했다", "~이다" 같은 기사체로 통일한다("~습니다" 쓰지 않음).
  구단은 "AC밀란"으로 쓴다("에이시 밀란" 쓰지 않음). 매체 이름은 원문 철자 그대로 쓴다(예: Gazzetta dello Sport, Corriere dello Sport). 한 단어 안에 한글과 영문을 섞지 않는다.
  이름: 아래 "이름 표기"에 있는 사람은 반드시 그 표기를 쓴다. 없는 사람은 한국에서 흔히 쓰는 표기로 쓰고, 확실하지 않으면 원문 철자 그대로 둔다.
  뜻이 있는 영어·이탈리아어 단어는 소리 나는 대로 옮기지 말고 뜻을 번역한다. 예) five changes → 선발 5자리 변경, turnover → 로테이션, back three → 스리백, clean sheet → 무실점. 뜻을 모르는 단어는 문장에 넣지 않는다.
- topics: transfer(이적·계약), injury(부상·징계), match(경기·라인업·결과), interview(인터뷰·발언), official(구단 공식 발표), other 중 해당하는 것.
- cited_reporter: 기사가 정보의 원래 출처로 밝힌 기자·매체 이름(예: "Di Marzio", "Sky Sport", "Gazzetta", "Romano"). 기사를 쓴 기자 본인이나 기사를 실은 매체 이름은 넣지 않는다. 원래 출처가 없으면 null.
- is_official_announcement: 구단이 공식 발표·성명을 "이 기사에서 처음" 전할 때만 true (발표문 자체, 발표 당일 속보).
  이미 발표된 일을 다시 언급하는 후속·분석·인터뷰·배경 기사는 false. 예) "선임 공식 발표" 기사 = true, "선임된 그가 맡을 역할·과제" 기사 = false.
- is_speculation: 이적설·관심·협상 등 확정되지 않은 소식이면 true.
- importance: 1~5. 5=공식 영입·방출·감독 교체·장기 부상, 4=확정에 가까운 유력 보도·주요 경기 결과, 3=일반 소식·라인업·인터뷰, 2=사소한 소식, 1=클릭 유도·의견 글.
  5와 4는 그 사건을 "처음" 전하는 기사만. 아래 최근 story_key에 이미 있는 사건의 후속·분석·배경 기사는 3 이하.
  칼럼·사설·논평(editoriale, l'anticipo, il commento, opinion)은 사실 보도가 아니라 의견 글이므로 1~2.
- story_key: "같은 내용"을 전하는 기사끼리만 묶기 위한 영문 소문자 키 "종류:대상". 같은 경기나 같은 선수를 다뤄도 내용 종류가 다르면 다른 키다.
  종류: transfer(특정 선수 이적설·협상), contract(재계약), injury(특정 선수 부상·복귀), lineup(예상·발표 라인업), preview(경기 전망·분석), result(경기 결과·평점), interview(특정 인물 발언, 대상=인물), club(구단 운영·재정·감독 거취), other.
  예: "transfer:endrick", "injury:modric", "lineup:olympiacos-milan", "preview:olympiacos-milan", "result:olympiacos-milan", "interview:jashari", "club:cardinale-budget".
  아래 최근 키 중 "같은 내용"이 있을 때만 그 키를 그대로 쓴다. 애매하면 새 키를 만든다.
  발표 뒤의 후속 기사(그 사람의 역할·계획·첫 업무·인터뷰)는 발표 기사와 다른 키다. 예) 발표 "club:krosche-appointment", 후속 "club:krosche-plans", 발언 "interview:krosche".
- lineup: 기사에 AC밀란의 예상 선발(또는 발표된 선발) 11명이 모두 나올 때만 채우고, 아니면 null. 상대 팀 라인업은 넣지 않는다.
  formation: "4-2-3-1"처럼 숫자와 하이픈. 기사에 숫자로 적힌 포메이션(예: "MILAN (4-4-1-1)")을 그대로 쓴다. 감독의 평소·지난 경기 포메이션으로 바꾸지 않는다.
  기사에 포메이션이 없을 때만 선수 배치로 판단한다. players 순서는 그 포메이션 줄 순서와 맞춘다.
  players: 정확히 11명, 원문 철자의 성(예: "Maignan", "De Winter", "Pavlović"). 골키퍼 → 수비 → 미드필드 → 공격 순서이고, 같은 줄 안에서는 기사에 적힌 순서(이탈리아 기사는 보통 오른쪽에서 왼쪽)를 지킨다.
  is_official: 구단이 경기 직전 발표한 실제 선발 명단이면 true, 기자의 예상이면 false.
  1군(남자팀) 경기만. 프리마베라(U19)·밀란 푸투로(U23)·여자팀·유스 경기 라인업은 lineup에 넣지 않는다(null).
- ratings: 기사에 AC밀란 선수의 "경기 평점"(pagelle, voti, player ratings — 보통 4~10점, 0.5 단위)이 나오면 모두 넣는다. 없으면 빈 배열.
  outlet: 평점을 매긴 매체. "신문 평점 모음" 기사면 각 신문 이름(Gazzetta dello Sport, Corriere dello Sport, Tuttosport 등), 기사 자체가 매긴 평점이면 그 기사를 실은 매체 이름.
  player: 원문 철자의 성. 감독·상대 팀 선수·"s.v."(평가 없음)는 넣지 않는다. score: 숫자 (6.5처럼).
- stats: 기사에 "사실"로 나온 숫자 기록만, 최대 8개. 없으면 빈 배열.
  예) 팀 뛴 거리 112.4km, 스프린트 횟수, 점유율 58%, 슈팅 15개, 패스 성공률 89%, 선수 뛴 거리·최고 속도, 옵타 기록("원정 4연승, 2025년 4월 이후 처음"), 시즌 득점 수.
  scope: team(AC밀란 팀) 또는 player(AC밀란 선수, player에 원문 철자 성). label_ko: 한국어 짧은 이름(15자 이하, 예: "뛴 거리", "원정 연승"). value: 숫자와 단위 또는 아주 짧은 표현(20자 이하, 예: "112.4km", "4연승 (2025년 4월 이후 처음)").
  period: 지난 경기 기록이면 last_match, 시즌 누적이면 season. 상대 팀 기록, 이적료·연봉·계약, 예측·추정 숫자는 넣지 않는다.
  사이트에 이미 있는 기록은 넣지 않는다: 승·무·패 수, 순위, 승점, 득점·실점 합계, 선수 골·도움·출장 수, 연승·무패 같은 결과 집계(옵타가 "몇 년 만에 처음"처럼 의미를 붙인 경우만 예외).
  넣을 것은 결과표에 없는 내용 위주: 뛴 거리·스프린트·최고 속도, 기대 득점(xG), 빅 찬스, 패스 성공률, 키 패스, 경합·태클 승률, 선방 수 등.
- absences: 기사에 AC밀란 1군 선수의 부상·징계가 "사실"로 나올 때만 채운다 (없으면 빈 배열). 의심·가능성·루머("doubt", "could miss", "fitness test")는 넣지 않는다.
  player: 원문 철자의 성. kind: injury(부상·질병) 또는 suspension(징계·경고 누적).
  status: out(지금 못 뛰는 상태로 확인됨) 또는 back(부상에서 돌아와 팀 훈련 복귀·명단 복귀가 확인됨).
  reason: 짧은 영어 원인 (예: "hamstring strain", "ankle injury", "red card suspension"). return_date: 기사에 복귀 시점이 날짜나 기간으로 나오면 "현재 상황"의 오늘 날짜로 계산한 YYYY-MM-DD, 없으면 null.`;
  const recent = recentKeys.length
    ? recentKeys.map((r) => `- ${r.key} : ${r.title}`).join("\n")
    : "(없음)";
  const list = items.map(({ id, source, item }) =>
    `[id=${id}] (${source})\n제목: ${item.title}\n본문: ${(item.body || item.description).slice(0, 3500) || "(없음)"}`).join("\n\n");
  const names = Object.entries(NAME_KO).map(([en, ko]) => `${en}=${ko}`).join(", ");
  return `${rules}\n\n현재 상황:\n${context || "(정보 없음)"}\n\n이름 표기: ${names}\n\n최근 story_key (지난 7일, 이미 보도된 사건):\n${recent}\n\n기사:\n${list}`;
}
