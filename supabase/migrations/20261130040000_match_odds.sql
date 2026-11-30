-- 다음 경기 배당 기반 예상 확률 (The Odds API 무료 등급, milan-frequent 에서 수집).
-- 업체별 배당(1/배당)을 합 1이 되게 고친 뒤(업체 마진 제거) 업체들의 중앙값을 쓴다. 밀란 기준 승·무·패.
-- 화면에는 확률만 보여주고 업체 이름·링크는 넣지 않는다 (베팅 권유 아님).
create table match_odds (
  match_id    bigint primary key references matches (id) on delete cascade,
  win         numeric(4, 3) not null,
  draw        numeric(4, 3) not null,
  loss        numeric(4, 3) not null,
  bookmakers  smallint not null,          -- 계산에 쓴 업체 수
  updated_at  timestamptz not null default now()
);

alter table match_odds enable row level security;
grant select on match_odds to anon, authenticated;
create policy "public read" on match_odds for select to anon, authenticated using (true);
