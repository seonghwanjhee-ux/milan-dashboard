-- 경기 사건: 득점(시간·득점자)·경고·퇴장. 위키백과 시즌 문서의 경기 상자(football box)에서 받는다.
-- side: 그 사건이 기록된 쪽 (자책골은 득을 본 팀 쪽에 적히고 선수는 상대 팀 선수)
create table match_events (
  match_id     bigint not null references matches (id) on delete cascade,
  seq          smallint not null,                    -- 경기 안 순서 (시간순)
  minute       smallint not null,
  stoppage     smallint,                             -- 추가시간 (45+2 → minute 45, stoppage 2)
  kind         text not null check (kind in ('goal', 'penalty_goal', 'own_goal', 'yellow', 'second_yellow', 'red')),
  side         text not null check (side in ('milan', 'opponent')),
  player_name  text not null,
  player_id    bigint references players (id) on delete set null,
  source_url   text,
  updated_at   timestamptz not null default now(),
  primary key (match_id, seq)
);
create index match_events_player_idx on match_events (player_id);

alter table match_events enable row level security;
grant select on match_events to anon, authenticated;
create policy "public read" on match_events for select to anon, authenticated using (true);
