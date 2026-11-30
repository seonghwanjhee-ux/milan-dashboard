-- 뉴스 목록 한 번에: 기사 여러 개의 이모지 반응 수 → {"91": {"🔥": 3}, ...} (최대 100개)
create or replace function fan_reaction_counts(p_ids bigint[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(target_id::text, counts), '{}'::jsonb)
  from (
    select target_id, jsonb_object_agg(e, n) as counts
    from (select target_id, choice->>'emoji' as e, count(*) as n from fan_votes
          where kind = 'reaction' and target_id = any(p_ids[1:100]) group by 1, 2) r
    group by target_id
  ) t;
$$;

revoke all on function fan_reaction_counts(bigint[]) from public;
grant execute on function fan_reaction_counts(bigint[]) to anon, authenticated;
