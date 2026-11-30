-- 익명 팬 참여: 기사 반응(이모지), 경기 MOTM 투표, 승부 예측, 팬 예상 라인업.
-- 로그인·개인정보 없음. 브라우저가 만든 무작위 기기 ID를 해시해서 "대상마다 기기당 1표"만 막는다.
-- 표는 브라우저가 직접 읽거나 쓸 수 없고(RLS, 정책 없음), 아래 두 함수로만 넣고 집계를 본다.

create table fan_votes (
  kind        text not null check (kind in ('reaction', 'motm', 'score', 'lineup')),
  target_id   bigint not null,          -- reaction: news_articles.id / 나머지: matches.id
  voter       text not null,            -- sha256(기기 ID) — 원래 ID는 저장하지 않음
  choice      jsonb not null,
  created_at  timestamptz not null default now(),
  primary key (kind, target_id, voter)
);
create index fan_votes_target_idx on fan_votes (kind, target_id);

-- 도배 방지: IP 해시별 10분당 투표 수
create table fan_vote_rate (
  ip_hash       text not null,
  window_start  timestamptz not null,
  hits          integer not null default 0,
  primary key (ip_hash, window_start)
);

alter table fan_votes enable row level security;
alter table fan_vote_rate enable row level security;
revoke all on fan_votes, fan_vote_rate from anon, authenticated;

create or replace function fan_results(p_kind text, p_target bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'reaction' then (
      select coalesce(jsonb_object_agg(e, n), '{}'::jsonb)
      from (select choice->>'emoji' as e, count(*) as n from fan_votes where kind = 'reaction' and target_id = p_target group by 1) r)
    when 'motm' then (
      select jsonb_build_object('total', coalesce(sum(n), 0), 'top', coalesce(jsonb_agg(jsonb_build_object('player_id', pid, 'votes', n) order by n desc), '[]'::jsonb))
      from (select (choice->>'player_id')::bigint as pid, count(*) as n from fan_votes where kind = 'motm' and target_id = p_target
            group by 1 order by 2 desc limit 10) r)
    when 'score' then (
      select jsonb_build_object(
        'total', (select count(*) from fan_votes where kind = 'score' and target_id = p_target),
        'win', (select count(*) from fan_votes where kind = 'score' and target_id = p_target and (choice->>'milan')::int > (choice->>'opp')::int),
        'draw', (select count(*) from fan_votes where kind = 'score' and target_id = p_target and (choice->>'milan')::int = (choice->>'opp')::int),
        'loss', (select count(*) from fan_votes where kind = 'score' and target_id = p_target and (choice->>'milan')::int < (choice->>'opp')::int),
        'top', coalesce((select jsonb_agg(jsonb_build_object('milan', m, 'opp', o, 'votes', n) order by n desc)
                from (select (choice->>'milan')::int m, (choice->>'opp')::int o, count(*) n from fan_votes
                      where kind = 'score' and target_id = p_target group by 1, 2 order by 3 desc limit 5) t), '[]'::jsonb)))
    when 'lineup' then (
      -- 가장 많이 고른 포메이션 안에서, 칸마다 가장 많이 고른 선수
      with v as (select choice from fan_votes where kind = 'lineup' and target_id = p_target),
      top_f as (select choice->>'formation' f, count(*) n from v group by 1 order by 2 desc limit 1),
      slots as (
        select idx - 1 as slot, (pid #>> '{}')::bigint as player_id, count(*) as n
        from v, top_f, jsonb_array_elements(v.choice->'players') with ordinality as a(pid, idx)
        where v.choice->>'formation' = top_f.f group by 1, 2),
      best as (select distinct on (slot) slot, player_id, n from slots order by slot, n desc)
      select jsonb_build_object('total', (select count(*) from v), 'formation', (select f from top_f),
        'formation_votes', (select n from top_f),
        'slots', coalesce((select jsonb_agg(jsonb_build_object('slot', slot, 'player_id', player_id, 'votes', n) order by slot) from best), '[]'::jsonb)))
    else '{}'::jsonb end;
$$;

create or replace function cast_vote(p_kind text, p_target bigint, p_device text, p_choice jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_voter text;
  v_ip text;
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / 600) * 600);
  v_hits int;
  m record;
  v_ids bigint[];
begin
  if p_device is null or length(p_device) not between 16 and 100 then raise exception 'bad device'; end if;
  if pg_column_size(p_choice) > 2000 then raise exception 'choice too large'; end if;
  v_voter := encode(digest('milanhub:' || p_device, 'sha256'), 'hex');

  -- IP당 10분에 60표까지 (헤더가 없으면 기기 해시로 대신)
  v_ip := split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', v_voter), ',', 1);
  insert into fan_vote_rate (ip_hash, window_start, hits) values (encode(digest(v_ip, 'sha256'), 'hex'), v_window, 1)
    on conflict (ip_hash, window_start) do update set hits = fan_vote_rate.hits + 1 returning hits into v_hits;
  if v_hits > 60 then raise exception 'too many votes, try later'; end if;
  delete from fan_vote_rate where window_start < now() - interval '1 day';

  if p_kind = 'reaction' then
    if not exists (select 1 from news_articles where id = p_target and summary_ko is not null) then raise exception 'no article'; end if;
    if p_choice->>'emoji' not in ('🔥', '👍', '😮', '😢', '😡') then raise exception 'bad emoji'; end if;
    -- 같은 이모지를 다시 누르면 취소
    if exists (select 1 from fan_votes where kind = p_kind and target_id = p_target and voter = v_voter and choice = p_choice) then
      delete from fan_votes where kind = p_kind and target_id = p_target and voter = v_voter;
      return fan_results(p_kind, p_target);
    end if;
  else
    select id, result, kickoff_at into m from matches where id = p_target;
    if not found then raise exception 'no match'; end if;
    if p_kind = 'motm' then
      if m.result is null or m.kickoff_at < now() - interval '10 days' then raise exception 'voting closed'; end if;
      if not exists (select 1 from player_match_stats where match_id = p_target and participation = 'played'
                     and player_id = (p_choice->>'player_id')::bigint) then raise exception 'player did not play'; end if;
    elsif p_kind = 'score' then
      if m.result is not null or m.kickoff_at < now() then raise exception 'voting closed'; end if;
      if (p_choice->>'milan')::int not between 0 and 15 or (p_choice->>'opp')::int not between 0 and 15 then raise exception 'bad score'; end if;
    elsif p_kind = 'lineup' then
      if m.result is not null or m.kickoff_at < now() then raise exception 'voting closed'; end if;
      if coalesce(p_choice->>'formation', '') !~ '^[1-6](-[1-6]){1,4}$' then raise exception 'bad formation'; end if;
      select array_agg((x #>> '{}')::bigint) into v_ids from jsonb_array_elements(p_choice->'players') x;
      if coalesce(array_length(v_ids, 1), 0) <> 11
         or (select count(distinct id) from players where in_squad and id = any(v_ids)) <> 11 then raise exception 'bad lineup'; end if;
    else
      raise exception 'bad kind';
    end if;
  end if;

  insert into fan_votes (kind, target_id, voter, choice) values (p_kind, p_target, v_voter, p_choice)
    on conflict (kind, target_id, voter) do update set choice = excluded.choice, created_at = now();
  return fan_results(p_kind, p_target);
end;
$$;

revoke all on function cast_vote(text, bigint, text, jsonb), fan_results(text, bigint) from public;
grant execute on function cast_vote(text, bigint, text, jsonb), fan_results(text, bigint) to anon, authenticated;
