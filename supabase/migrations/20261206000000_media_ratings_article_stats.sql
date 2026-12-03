-- 기사에서 뽑은 경기 기록 (뉴스 AI가 요약하면서 함께 추출). 숫자마다 출처 기사를 남긴다.

-- 언론 평점 (pagelle): 매체별 선수 경기 평점. 같은 매체·선수는 최신 기사 값으로 덮는다
create table media_ratings (
  match_id     bigint not null references matches (id) on delete cascade,
  outlet       text not null,                          -- 평점을 매긴 매체 (Gazzetta dello Sport, Corriere dello Sport, ...)
  player_name  text not null,                          -- 원문 철자 성
  player_id    bigint references players (id) on delete set null,
  score        numeric(3, 1) not null check (score between 1 and 10),
  article_id   bigint references news_articles (id) on delete set null,
  source_url   text,
  updated_at   timestamptz not null default now(),
  primary key (match_id, outlet, player_name)
);
create index media_ratings_player_idx on media_ratings (player_id);

-- 기사 속 기록: 팀·선수 수치 (뛴 거리, 점유율, 옵타 기록 등). label은 한국어 짧은 이름
create table article_stats (
  id           bigint generated always as identity primary key,
  match_id     bigint references matches (id) on delete cascade,   -- 경기 기록이면, 시즌 기록이면 null
  scope        text not null check (scope in ('team', 'player')),
  player_id    bigint references players (id) on delete set null,
  player_name  text,
  label        text not null check (char_length(label) <= 40),
  value        text not null check (char_length(value) <= 40),
  article_id   bigint references news_articles (id) on delete cascade,
  source_url   text,
  created_at   timestamptz not null default now(),
  unique (article_id, label, player_name)
);
create index article_stats_match_idx on article_stats (match_id);
create index article_stats_player_idx on article_stats (player_id);

alter table media_ratings enable row level security;
alter table article_stats enable row level security;
grant select on media_ratings, article_stats to anon, authenticated;
create policy "public read" on media_ratings for select to anon, authenticated using (true);
create policy "public read" on article_stats for select to anon, authenticated using (true);
