-- football-data.org 무료 등급에서 받는 추가 데이터 (milan-frequent 에서 수집).

-- 1) 다음 경기 상대 전적 (경기당 1행, 다음 2~3경기만)
--    summary: {"total": 10, "wins": 6, "draws": 2, "losses": 2, "goals_for": 18, "goals_against": 9}  — 밀란 기준
--    matches: [{"date": "2025-04-05", "competition": "Serie A", "home": "AC Milan", "away": "Cagliari", "home_goals": 3, "away_goals": 1}]
create table match_h2h (
  match_id    bigint primary key references matches (id) on delete cascade,
  summary     jsonb not null,
  matches     jsonb not null,
  updated_at  timestamptz not null default now()
);

-- 2) 리그 득점·도움 순위 (날짜별 스냅샷, 상위 50명)
create table league_scorers (
  competition_code  text not null,
  season            smallint not null,
  snapshot_date     date not null,
  fd_player_id      bigint not null,
  player_name       text not null,
  team_fd_id        bigint,
  team_name         text,
  played            smallint,
  goals             smallint not null default 0,
  assists           smallint,
  penalties         smallint,
  primary key (competition_code, season, snapshot_date, fd_player_id)
);

-- 3) 리그 전체 경기 결과 (승점·득점 페이스 계산용, 시즌당 380행)
create table league_results (
  fd_match_id   bigint primary key,
  competition_code text not null,
  season        smallint not null,
  matchday      smallint,
  kickoff_at    timestamptz not null,
  status        text not null,
  home_fd_id    bigint not null,
  away_fd_id    bigint not null,
  home_goals    smallint,
  away_goals    smallint
);
create index league_results_season_idx on league_results (competition_code, season, matchday);

do $$
declare
  t text;
begin
  foreach t in array array['match_h2h', 'league_scorers', 'league_results'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select on %I to anon, authenticated', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end;
$$;
