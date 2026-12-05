// Sky Sport 세리에A 예상 라인업 페이지 (sport.sky.it/calcio/serie-a/probabili-formazioni) 읽기.
// 순수 함수만 (네트워크·DB 없음 → lib_test.ts로 테스트). robots.txt 에서 이 경로는 허용돼 있다.

export const SKY_PREDICTED_URL = "https://sport.sky.it/calcio/serie-a/probabili-formazioni";

export type SkyLineup = {
  /** 블록 id, 예: "milan-parma" (홈-원정) */
  match: string;
  home: boolean;
  formation: string;
  /** 골키퍼부터 기사 순서대로 11명. name = 성 ("Maignan M." → "Maignan") */
  players: { name: string; shirt: number | null }[];
};

const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").trim();

/** team(소문자 슬러그, 예: "milan")이 낀 경기 블록에서 그 팀의 예상 포메이션·선발 11명 */
export function parseSkyPredicted(html: string, team = "milan"): SkyLineup | null {
  const re = /<div id="([a-z0-9-]+)"[^>]*class="ftbl__predicted-lineups-hp"/g;
  const blocks = [...html.matchAll(re)];
  const idx = blocks.findIndex((b) => b[1].split("-").includes(team));
  if (idx < 0) return null;
  const start = blocks[idx].index!;
  const end = blocks[idx + 1]?.index ?? html.length;
  const block = html.slice(start, end);
  const home = blocks[idx][1].startsWith(`${team}-`);

  const side = home ? "home" : "away";
  const formation = block.match(new RegExp(`ftbl__formation-${side}">([0-9-]+)<`))?.[1];
  if (!formation) return null;

  // "Titolari" 표: 홈은 data-panel-left, 원정은 data-panel-right 줄
  const titolari = block.slice(block.indexOf(">Titolari<"));
  const panel = home ? 'data-panel-left="true"' : 'data-panel-right="true"';
  const rowStart = titolari.indexOf(`<tr class="ftbl__report-tabs-panel__col" ${panel}>`);
  if (rowStart < 0) return null;
  const row = titolari.slice(rowStart, titolari.indexOf("</tr>", rowStart));
  const players = [...row.matchAll(/jerseyNum">(\d*)<\/span><a[^>]*player--name"[^>]*>([^<]+)<\/a>/g)].map((m) => ({
    shirt: m[1] ? Number(m[1]) : null,
    name: strip(m[2]).replace(/\s+[A-Z]\.$/, ""),
  }));
  if (players.length !== 11) return null;
  return { match: blocks[idx][1], home, formation, players };
}
