-- 유럽대항전 리그 페이즈 순위 (예: 유로파리그 36팀). football-data 무료 등급에 없어서
-- 영어 위키백과 "20XX–YY UEFA Europa League league phase" 문서의 순위표를 읽는다 (출처 표기).
-- 팀 ID가 없는 소스라 팀 이름으로 구분한다. 같은 날 여러 번 받으면 그날 행을 덮어쓴다.
create table cup_standings (
  competition_code  text not null,               -- EL
  season            smallint not null,
  snapshot_date     date not null,               -- 받은 날 (KST)
  position          smallint not null,
  team_name         text not null,
  played            smallint not null,
  won               smallint not null,
  draw              smallint not null,
  lost              smallint not null,
  goals_for         smallint not null,
  goals_against     smallint not null,
  points            smallint not null,
  source_url        text,
  primary key (competition_code, season, snapshot_date, team_name)
);

alter table cup_standings enable row level security;
grant select on cup_standings to anon, authenticated;
create policy "public read" on cup_standings for select to anon, authenticated using (true);
