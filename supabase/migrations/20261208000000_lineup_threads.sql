-- 예상 라인업 댓글 (경기마다 스레드 하나: lineup:<match_id>)
alter table threads drop constraint threads_kind_check;
alter table threads add constraint threads_kind_check
  check (kind in ('match_preview', 'match_live', 'match_review', 'player', 'match_stats', 'chart', 'news', 'lineup'));

create or replace function ensure_thread(p_kind text, p_key text, p_title text) returns threads
language plpgsql security definer set search_path = public as $$
declare t threads;
begin
  select * into t from threads where kind = p_kind and target_key = p_key;
  if found then return t; end if;
  if p_kind not in ('player', 'match_stats', 'chart', 'news', 'lineup') then raise exception 'thread not open'; end if;
  if p_kind = 'player' and not exists (select 1 from players where id = split_part(p_key, ':', 2)::bigint) then raise exception 'bad target'; end if;
  if p_kind in ('match_stats', 'lineup') and not exists (select 1 from matches where id = split_part(p_key, ':', 2)::bigint) then raise exception 'bad target'; end if;
  if p_kind = 'news' and not exists (select 1 from news_articles where id = split_part(p_key, ':', 2)::bigint) then raise exception 'bad target'; end if;
  insert into threads (kind, target_key, title, match_id)
    values (p_kind, p_key, left(coalesce(p_title, p_key), 120),
            case when p_kind in ('match_stats', 'lineup') then split_part(p_key, ':', 2)::bigint end)
    on conflict (kind, target_key) do nothing;
  select * into t from threads where kind = p_kind and target_key = p_key;
  return t;
end; $$;
