-- 승부 예측은 로그인해야 할 수 있다. 투표자 = 계정 해시라 계정당 경기마다 예측 하나.
-- 화면의 '내 예측 코드' = 이 해시의 앞 6자리 (web/lib/fan.ts entryCode)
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
  -- 승부 예측은 로그인(가입 완료)한 사람만, 계정당 경기마다 하나 (기기를 바꿔도 같은 표)
  if p_kind = 'score' then
    if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'login required'; end if;
    v_voter := encode(digest('milanhub:user:' || auth.uid()::text, 'sha256'), 'hex');
  end if;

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

-- 아직 안 끝난 경기의 익명 예측은 지운다 (새 규칙과 섞이지 않게)
delete from fan_votes where kind = 'score' and user_id is null
  and target_id in (select id from matches where result is null);
