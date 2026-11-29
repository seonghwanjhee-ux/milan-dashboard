-- 이미지: 선수 사진(Wikimedia Commons), 구단 엠블럼(football-data.org), 배경 사진(Commons, 직접 고름).
-- 원본 사이트에서 매번 불러오지 않고 Supabase Storage(공개 읽기 버킷)에 저장해서 쓴다.
-- 라이선스(CC0, CC BY, CC BY-SA, 퍼블릭 도메인)와 작가 정보를 반드시 함께 저장한다.

-- 1) 선수 매핑에 Wikidata ID (예: Q2071) — 소스별 한 줄 구조를 그대로 따른다
alter table player_source_ids drop constraint player_source_ids_source_check;
alter table player_source_ids add constraint player_source_ids_source_check
  check (source in ('transfermarkt', 'understat', 'football_data', 'wikidata'));

-- 2) 선수 사진
create table player_images (
  player_id     bigint primary key references players (id) on delete cascade,
  source        text not null check (source in ('commons', 'manual')),
  file_title    text not null,                 -- Commons 파일명 (File: 뒤)
  storage_path  text not null,                 -- player-photos 버킷 안 경로
  original_url  text not null,                 -- Commons 파일 페이지
  author        text,                          -- 작가 (HTML 태그 뗀 텍스트)
  license       text not null,                 -- 예: CC BY-SA 4.0
  license_url   text,
  is_locked     boolean not null default false, -- true면 자동 갱신이 덮어쓰지 않음 (직접 교체한 사진)
  fetched_at    timestamptz not null default now()
);

-- 3) 배경 사진 (config/background_images.json 에 적은 파일만)
create table backgrounds (
  slug          text primary key,              -- 화면에서 부를 이름 (예: san-siro)
  file_title    text not null,
  storage_path  text not null,
  original_url  text not null,
  author        text,
  license       text not null,
  license_url   text,
  fetched_at    timestamptz not null default now()
);

-- 4) 팀 (세리에A 20팀). 엠블럼은 경기·일정·순위표의 작은 아이콘(64px 이하)으로만 쓴다
create table teams (
  fd_team_id          bigint primary key,      -- football-data.org 팀 ID (matches.opponent_fd_id, standings_snapshots.team_fd_id)
  name                text not null,
  short_name          text,
  tla                 text,
  crest_source_url    text,                    -- 받아 온 원본 주소
  crest_storage_path  text,                    -- team-crests 버킷 안 경로
  updated_at          timestamptz not null default now()
);

do $$
declare
  t text;
begin
  foreach t in array array['player_images', 'backgrounds', 'teams'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select on %I to anon, authenticated', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end;
$$;

-- 5) Storage 버킷: 공개 읽기 (쓰기는 secret key로만). 이미지 형식만, 5MB 이하
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('player-photos', 'player-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('team-crests',   'team-crests',   true, 5242880, array['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp']),
  ('backgrounds',   'backgrounds',   true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
