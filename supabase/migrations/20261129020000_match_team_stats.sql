-- 끝난 경기의 팀 기록 (Transfermarkt 경기 통계 페이지).
-- stats 한 칸: {"possession": [밀란, 상대], "shots": [..], "shots_off": [..], "saves": [..], "corners": [..],
--              "free_kicks": [..], "fouls": [..], "offsides": [..]}  — 늘 [밀란, 상대] 순서
create table match_team_stats (
  match_id    bigint primary key references matches (id) on delete cascade,
  stats       jsonb not null,
  source_url  text,
  updated_at  timestamptz not null default now()
);

alter table match_team_stats enable row level security;
grant select on match_team_stats to anon, authenticated;
create policy "public read" on match_team_stats for select to anon, authenticated using (true);
