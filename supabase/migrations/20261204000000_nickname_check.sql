-- 가입·닉네임 변경 화면에서 입력하는 동안 중복 확인 (true = 쓸 수 있음). 본인 닉네임은 사용 가능으로 본다.
create or replace function nickname_available(p_nickname text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_nickname ~ '^[가-힣A-Za-z0-9_]{2,12}$'
     and not exists (select 1 from profiles where lower(nickname) = lower(p_nickname) and id is distinct from auth.uid());
$$;
revoke all on function nickname_available(text) from public;
grant execute on function nickname_available(text) to authenticated;
