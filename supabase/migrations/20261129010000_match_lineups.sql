-- 밀란 선발 라인업·포메이션.
--   actual    : 끝난 경기의 실제 선발 (Transfermarkt 경기 페이지, 선수 위치 좌표 포함)
--   predicted : 다음 경기 예상 선발 (뉴스 기사의 예상 라인업을 Gemini가 뽑아낸 것)
-- players 한 칸: {"player_id": 1|null, "name": "Maignan", "shirt": 16|null, "x": 50, "y": 86, "captain": false}
--   x·y는 경기장 안 위치(%) — x 0=왼쪽 100=오른쪽, y 0=상대 골문 쪽 100=우리 골문 쪽
create table match_lineups (
  match_id     bigint not null references matches (id) on delete cascade,
  kind         text not null check (kind in ('actual', 'predicted')),
  formation    text,                                   -- 예: 4-2-3-1, 3-5-2 flat
  players      jsonb not null,
  source_name  text not null,                          -- Transfermarkt / 기사 매체·기자
  source_url   text,
  article_id   bigint references news_articles (id) on delete set null,
  updated_at   timestamptz not null default now(),
  primary key (match_id, kind)
);

alter table match_lineups enable row level security;
grant select on match_lineups to anon, authenticated;
create policy "public read" on match_lineups for select to anon, authenticated using (true);
