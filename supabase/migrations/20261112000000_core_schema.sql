-- 1단계 핵심 스키마 (초안)
-- 규칙
--   * 시각은 timestamptz(UTC 저장, 화면에서 KST 변환), 날짜만 있는 값은 date
--   * 금액은 유로 정수(bigint)
--   * 시즌은 시작 연도 (2026-27 시즌 = 2026)
--   * 값 목록이 정해진 칸은 enum 타입 대신 text + check (나중에 값 추가가 쉬움)

-- 공용: 행이 수정될 때 updated_at 자동 갱신
create function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================
-- 선수
-- ============================================================

-- 선수 기본 정보. Transfermarkt 스쿼드 페이지가 기준(마스터).
-- 화면: 스쿼드 표, 계약 만료 타임라인, 선수 상세
create table players (
  id              bigint generated always as identity primary key,
  name            text not null,                 -- 대표 표기 (Transfermarkt)
  name_ko         text,                          -- 한국어 표기, 직접 입력
  position        text,                          -- 세부 포지션 원문 (예: Centre-Back)
  position_group  text check (position_group in ('GK', 'DF', 'MF', 'FW')),  -- 포지션 필터용
  shirt_number    smallint,
  birth_date      date,
  nationality     text,
  height_cm       smallint,
  foot            text,
  joined_on       date,
  contract_until  date,
  in_squad        boolean not null default true, -- 현재 1군 여부 (떠난 선수도 기록은 남김)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger players_updated_at before update on players
  for each row execute function set_updated_at();

-- 소스별 선수 ID·이름 표기 매핑. 선수 1명 = 소스마다 최대 1행.
create table player_source_ids (
  player_id         bigint not null references players (id) on delete cascade,
  source            text not null check (source in ('transfermarkt', 'understat', 'football_data')),
  source_player_id  text not null,
  source_name       text,                          -- 그 소스의 이름 표기
  primary key (source, source_player_id),
  unique (player_id, source)
);

-- 매핑에 실패한 선수 기록. 직접 player_source_ids에 채워 넣으면
-- 다음 수집 때 수집기가 이 목록에서 지움. (공개하지 않음)
create table unmapped_players (
  source            text not null,
  source_player_id  text not null,
  source_name       text not null,
  context           jsonb,                         -- 판단에 도움 되는 정보 (포지션, 생년월일 등)
  first_seen_at     timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  primary key (source, source_player_id)
);

-- ============================================================
-- 경기·순위
-- ============================================================

-- 밀란 경기만 저장 (football-data.org). xG는 Understat 복구 시 채움.
-- 화면: 다음 경기 카드, 최근 5경기 폼, 경기별 xG 차트, 경기 메뉴
create table matches (
  id                 bigint generated always as identity primary key,
  fd_match_id        bigint unique,
  understat_match_id bigint unique,
  competition_code   text not null,                -- SA(세리에A), CL(챔스) 등
  competition_name   text not null,
  season             smallint not null,
  matchday           smallint,                     -- 라운드
  stage              text,                         -- 챔스 단계 (LEAGUE_STAGE 등)
  kickoff_at         timestamptz not null,
  status             text not null,                -- football-data 상태값 그대로 (TIMED, FINISHED 등)
  is_home            boolean not null,
  opponent_name      text not null,
  opponent_fd_id     bigint,
  milan_goals        smallint,
  opponent_goals     smallint,
  result             char(1) generated always as (
                       case
                         when milan_goals is null or opponent_goals is null then null
                         when milan_goals > opponent_goals then 'W'
                         when milan_goals = opponent_goals then 'D'
                         else 'L'
                       end) stored,
  xg_for             numeric(4, 2),
  xg_against         numeric(4, 2),
  updated_at         timestamptz not null default now()
);
create index matches_kickoff_idx on matches (kickoff_at);
create trigger matches_updated_at before update on matches
  for each row execute function set_updated_at();

-- 리그 순위표 이력. 덮어쓰지 않고 수집한 날(KST)마다 20개 팀 전체를 쌓음.
-- 화면: 핵심 지표(순위·변동·승점)
create table standings_snapshots (
  competition_code  text not null,
  season            smallint not null,
  snapshot_date     date not null,                 -- 수집한 날 (KST 기준)
  matchday          smallint,                      -- 그 시점 리그 라운드
  team_fd_id        bigint not null,
  team_name         text not null,
  position          smallint not null,
  played            smallint not null,
  won               smallint not null,
  draw              smallint not null,
  lost              smallint not null,
  goals_for         smallint not null,
  goals_against     smallint not null,
  points            smallint not null,
  primary key (competition_code, season, snapshot_date, team_fd_id)
);

-- ============================================================
-- 선수 기록
-- ============================================================

-- 시즌 누적 기본 기록 (Transfermarkt). 현재 누적값이라 덮어씀.
-- 화면: 스쿼드 표(출전시간·골·도움·경고), 선수 상세
create table player_season_stats (
  player_id            bigint not null references players (id) on delete cascade,
  season               smallint not null,
  competition_code     text not null,
  source               text not null default 'transfermarkt',
  squad_calls          smallint,                   -- 명단 포함 횟수
  appearances          smallint,
  minutes              integer,
  goals                smallint,
  assists              smallint,
  yellow_cards         smallint,
  second_yellow_cards  smallint,
  red_cards            smallint,
  subs_on              smallint,
  subs_off             smallint,
  updated_at           timestamptz not null default now(),
  primary key (player_id, season, competition_code)
);
create trigger player_season_stats_updated_at before update on player_season_stats
  for each row execute function set_updated_at();

-- 시즌 누적 xG 기록 (Understat, 복구 대기). 기본 기록과 소스·갱신 시점이 달라 분리.
-- 화면: 스쿼드 표(xG·xA), 핵심 지표, 선수 상세
create table player_season_xg (
  player_id         bigint not null references players (id) on delete cascade,
  season            smallint not null,
  competition_code  text not null,
  source            text not null default 'understat',
  xg                numeric(5, 2),
  xa                numeric(5, 2),
  npxg              numeric(5, 2),
  shots             smallint,
  key_passes        smallint,
  updated_at        timestamptz not null default now(),
  primary key (player_id, season, competition_code)
);
create trigger player_season_xg_updated_at before update on player_season_xg
  for each row execute function set_updated_at();

-- 경기별 선수 기록. 수집 경로는 3단계에서 확인 (Transfermarkt 선수별 경기 기록 예정).
-- 화면: 선수 상세(경기별 기록)
create table player_match_stats (
  player_id    bigint not null references players (id) on delete cascade,
  match_id     bigint not null references matches (id) on delete cascade,
  source       text not null,
  started      boolean,
  minutes      smallint,
  goals        smallint,
  assists      smallint,
  yellow_cards smallint,
  red_cards    smallint,
  xg           numeric(4, 2),
  xa           numeric(4, 2),
  updated_at   timestamptz not null default now(),
  primary key (player_id, match_id)
);
create index player_match_stats_match_idx on player_match_stats (match_id);
create trigger player_match_stats_updated_at before update on player_match_stats
  for each row execute function set_updated_at();

-- ============================================================
-- 시장가치·결장·이적·연봉
-- ============================================================

-- 시장가치 이력. Transfermarkt가 값을 매긴 날짜별 1행, 새 시점만 추가.
-- 화면: 스쿼드 표(최신값), 선수 상세(추이 차트)
create table market_values (
  player_id     bigint not null references players (id) on delete cascade,
  valued_on     date not null,                     -- Transfermarkt 평가일
  value_eur     bigint not null,
  club_name     text,                              -- 당시 소속팀
  collected_at  timestamptz not null default now(),
  primary key (player_id, valued_on)
);

-- 부상·징계. 현재 결장자 페이지 + 선수별 부상 이력 페이지.
-- 화면: 다음 경기 카드(결장 인원), 상태 배지, 부상·결장 목록, 선수 상세(부상 이력)
create table absences (
  id            bigint generated always as identity primary key,
  player_id     bigint not null references players (id) on delete cascade,
  kind          text not null check (kind in ('injury', 'suspension')),
  reason        text not null,                     -- 원문 (예: Hamstring strain). 한국어는 화면에서 변환
  started_on    date not null,
  until_on      date,                              -- 종료일 또는 복귀 예상일
  games_missed  smallint,
  is_current    boolean not null default false,    -- 현재 결장자 페이지에 있으면 true
  updated_at    timestamptz not null default now(),
  unique (player_id, kind, started_on)
);
create index absences_current_idx on absences (player_id) where is_current;
create trigger absences_updated_at before update on absences
  for each row execute function set_updated_at();

-- 이적 이력 (Transfermarkt). 이적료는 "임대", "자유 이적" 같은 문구가 있어 원문도 보관.
-- 화면: 선수 상세
create table transfers (
  id                bigint generated always as identity primary key,
  player_id         bigint not null references players (id) on delete cascade,
  tm_transfer_id    bigint unique,
  transfer_date     date,
  season_label      text,                          -- 예: 21/22
  from_club         text,
  to_club           text,
  fee_text          text,
  fee_eur           bigint,                        -- 숫자로 읽을 수 있을 때만
  market_value_eur  bigint                         -- 이적 당시 시장가치
);
create index transfers_player_idx on transfers (player_id);

-- 연봉 추정치. 공개 보도를 보고 직접 입력 (자동 수집 없음).
-- 화면: 선수 상세 ("추정치" 표기)
create table salaries (
  player_id         bigint not null references players (id) on delete cascade,
  season            smallint not null,
  gross_annual_eur  bigint,
  net_annual_eur    bigint,
  source_name       text not null,                 -- 출처 매체
  source_url        text,
  note              text,
  entered_at        timestamptz not null default now(),
  primary key (player_id, season)
);

-- ============================================================
-- 뉴스
-- ============================================================

-- RSS 소스 목록. 신뢰도는 매체 기준 기본값.
create table news_sources (
  id           bigint generated always as identity primary key,
  name         text not null,
  feed_url     text not null unique,
  site_url     text,
  language     text not null,                      -- it, en, ko ...
  credibility  text not null check (credibility in ('official', 'reliable', 'rumor')),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

-- 기사. 전문은 저장하지 않음 (원문 제목·링크·한국어 요약만).
-- 화면: 뉴스 피드
create table news_articles (
  id             bigint generated always as identity primary key,
  source_id      bigint not null references news_sources (id),
  title          text not null,                    -- 원문 제목
  url            text not null,
  url_hash       text not null unique,             -- 정규화한 URL의 해시 (중복 제거)
  published_at   timestamptz not null,
  summary_ko     text,                             -- 한국어 요약 3줄 이내 (Gemini)
  credibility    text not null check (credibility in ('official', 'reliable', 'rumor')),
  topics         text[] not null default '{}'
                   check (topics <@ array['transfer', 'injury', 'match', 'interview', 'other']),
  summarized_at  timestamptz,
  summary_error  text,
  created_at     timestamptz not null default now()
);
create index news_articles_published_idx on news_articles (published_at desc);
create index news_articles_topics_idx on news_articles using gin (topics);

-- 기사에 언급된 선수 (태그 필터용)
create table news_article_players (
  article_id  bigint not null references news_articles (id) on delete cascade,
  player_id   bigint not null references players (id) on delete cascade,
  primary key (article_id, player_id)
);
create index news_article_players_player_idx on news_article_players (player_id);

-- ============================================================
-- 수집 작업 실행 이력
-- ============================================================

-- 화면: 헤더의 "마지막 데이터 갱신 시각" (공개 칸은 아래 권한에서 제한)
create table job_runs (
  id               bigint generated always as identity primary key,
  job_name         text not null,                  -- milan-frequent, milan-nightly, news-rss
  source           text,                           -- transfermarkt, understat, football_data, rss
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  status           text not null default 'running'
                     check (status in ('running', 'success', 'partial', 'failed', 'blocked')),
  items_processed  integer not null default 0,
  error_message    text,
  details          jsonb
);
create index job_runs_lookup_idx on job_runs (source, started_at desc);

-- ============================================================
-- 권한: 프론트엔드(anon·authenticated)는 읽기만
-- 수집기·Edge Function은 secret key(service_role)로 쓰기 — RLS를 거치지 않음
-- ============================================================

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'players', 'player_source_ids', 'matches', 'standings_snapshots',
    'player_season_stats', 'player_season_xg', 'player_match_stats',
    'market_values', 'absences', 'transfers', 'salaries',
    'news_sources', 'news_articles', 'news_article_players'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select on %I to anon, authenticated', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end;
$$;

-- 매핑 실패 목록: 비공개 (RLS만 켜고 정책 없음 = 읽기 불가)
alter table unmapped_players enable row level security;
revoke all on unmapped_players from anon, authenticated;

-- 실행 이력: 갱신 시각 표시에 필요한 칸만 공개, 에러 메시지·상세는 비공개
alter table job_runs enable row level security;
revoke all on job_runs from anon, authenticated;
grant select (job_name, source, status, finished_at) on job_runs to anon, authenticated;
create policy "public read" on job_runs for select to anon, authenticated using (true);
