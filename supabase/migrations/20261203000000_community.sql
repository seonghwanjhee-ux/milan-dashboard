-- 5단계: 로그인 회원·댓글 게시판·팬 평점·예측 랭킹·내 포메이션 (설계: docs/08-login-community-design.md)
-- 원칙: 표는 브라우저가 직접 쓰지 못하고, 모든 쓰기는 아래 함수(security definer)가 auth.uid()로 검사한다.
-- 회원 정보는 소셜 고유 ID(auth.users.id)와 닉네임만. 이메일 칸은 없다.

-- ============================================================
-- 회원
-- ============================================================
create table profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  nickname          text not null unique check (nickname ~ '^[가-힣A-Za-z0-9_]{2,12}$'),
  provider          text not null,
  role              text not null default 'user' check (role in ('user', 'admin')),
  age_confirmed_at  timestamptz not null,
  terms_version     text not null,
  suspended_until   timestamptz,
  created_at        timestamptz not null default now()
);
alter table profiles enable row level security;
revoke all on profiles from anon, authenticated;
grant select on profiles to authenticated;
create policy "own profile" on profiles for select to authenticated using (id = auth.uid());

-- 가입 마무리: 닉네임 + 만 14세 확인 + 약관 동의
create or replace function complete_signup(p_nickname text, p_age_ok boolean, p_terms_version text) returns profiles
language plpgsql security definer set search_path = public as $$
declare v profiles; v_provider text;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  if not coalesce(p_age_ok, false) then raise exception 'age not confirmed'; end if;
  if p_nickname !~ '^[가-힣A-Za-z0-9_]{2,12}$' then raise exception 'bad nickname'; end if;
  if exists (select 1 from profiles where lower(nickname) = lower(p_nickname) and id <> auth.uid()) then raise exception 'nickname taken'; end if;
  select coalesce(raw_app_meta_data->>'provider', 'unknown') into v_provider from auth.users where id = auth.uid();
  insert into profiles (id, nickname, provider, age_confirmed_at, terms_version)
    values (auth.uid(), p_nickname, v_provider, now(), coalesce(p_terms_version, 'v1'))
    on conflict (id) do update set nickname = excluded.nickname
    returning * into v;
  return v;
end; $$;

create or replace function update_nickname(p_nickname text) returns profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  if p_nickname !~ '^[가-힣A-Za-z0-9_]{2,12}$' then raise exception 'bad nickname'; end if;
  if exists (select 1 from profiles where lower(nickname) = lower(p_nickname) and id <> auth.uid()) then raise exception 'nickname taken'; end if;
  update profiles set nickname = p_nickname where id = auth.uid() returning * into v;
  if v.id is null then raise exception 'login required'; end if;
  return v;
end; $$;

-- 탈퇴: 인증 계정을 지우면 profiles가 지워지고, 댓글은 남고 작성자만 끊긴다(on delete set null)
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  delete from auth.users where id = auth.uid();
end; $$;

-- ============================================================
-- 게시판: 스레드·댓글·공감·신고
-- ============================================================
create table threads (
  id               bigint generated always as identity primary key,
  kind             text not null check (kind in ('match_preview', 'match_live', 'match_review', 'player', 'match_stats', 'chart', 'news')),
  target_key       text not null check (target_key ~ '^[a-z_]+:[a-z0-9_]+$'),
  match_id         bigint references matches (id) on delete cascade,
  title            text not null,
  opens_at         timestamptz,
  closes_at        timestamptz,
  comment_count    integer not null default 0,
  last_comment_at  timestamptz,
  created_at       timestamptz not null default now(),
  unique (kind, target_key)
);
create index threads_match_idx on threads (match_id);
alter table threads enable row level security;
grant select on threads to anon, authenticated;
create policy "public read" on threads for select to anon, authenticated using (true);

create table comments (
  id            bigint generated always as identity primary key,
  thread_id     bigint not null references threads (id) on delete cascade,
  parent_id     bigint references comments (id) on delete cascade,
  author_id     uuid references profiles (id) on delete set null,
  body          text not null check (char_length(body) between 1 and 1000),
  status        text not null default 'visible' check (status in ('visible', 'deleted', 'hidden_reports', 'hidden_admin')),
  like_count    integer not null default 0,
  report_count  integer not null default 0,
  created_at    timestamptz not null default now(),
  edited_at     timestamptz
);
create index comments_thread_idx on comments (thread_id, id);
create index comments_author_idx on comments (author_id, created_at);
alter table comments enable row level security;
revoke all on comments from anon, authenticated;   -- 읽기는 아래 뷰, 쓰기는 함수로만

create table comment_likes (
  comment_id  bigint not null references comments (id) on delete cascade,
  user_id     uuid not null references profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create table comment_reports (
  comment_id  bigint not null references comments (id) on delete cascade,
  user_id     uuid not null references profiles (id) on delete cascade,
  reason      text not null check (reason in ('spam', 'abuse', 'hate', 'privacy', 'other')),
  created_at  timestamptz not null default now(),
  primary key (comment_id, user_id)
);
alter table comment_likes enable row level security;
alter table comment_reports enable row level security;
revoke all on comment_likes, comment_reports from anon, authenticated;

-- 공개용 댓글 뷰: 숨김 글 제외, 삭제 글은 본문을 비움, 탈퇴한 작성자는 닉네임 없음
create view comments_view as
  select c.id, c.thread_id, c.parent_id,
         p.nickname as author_nickname,
         (c.author_id is not null and c.author_id = auth.uid()) as is_mine,
         case when c.status = 'deleted' then '' else c.body end as body,
         c.status, c.like_count, c.created_at, c.edited_at,
         exists (select 1 from comment_likes l where l.comment_id = c.id and l.user_id = auth.uid()) as liked
  from comments c left join profiles p on p.id = c.author_id
  where c.status in ('visible', 'deleted');
grant select on comments_view to anon, authenticated;

create or replace function bump_comment_count() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update threads set comment_count = comment_count + 1, last_comment_at = new.created_at where id = new.thread_id;
  return new;
end; $$;
create trigger comments_count after insert on comments for each row execute function bump_comment_count();

-- 스레드 찾기/만들기 (선수·경기 기록·차트·뉴스 스레드는 첫 댓글 때 생긴다)
create or replace function ensure_thread(p_kind text, p_key text, p_title text) returns threads
language plpgsql security definer set search_path = public as $$
declare t threads;
begin
  select * into t from threads where kind = p_kind and target_key = p_key;
  if found then return t; end if;
  if p_kind not in ('player', 'match_stats', 'chart', 'news') then raise exception 'thread not open'; end if;
  if p_kind = 'player' and not exists (select 1 from players where id = split_part(p_key, ':', 2)::bigint) then raise exception 'bad target'; end if;
  if p_kind = 'match_stats' and not exists (select 1 from matches where id = split_part(p_key, ':', 2)::bigint) then raise exception 'bad target'; end if;
  if p_kind = 'news' and not exists (select 1 from news_articles where id = split_part(p_key, ':', 2)::bigint) then raise exception 'bad target'; end if;
  insert into threads (kind, target_key, title, match_id)
    values (p_kind, p_key, left(coalesce(p_title, p_key), 120),
            case when p_kind = 'match_stats' then split_part(p_key, ':', 2)::bigint end)
    on conflict (kind, target_key) do nothing;
  select * into t from threads where kind = p_kind and target_key = p_key;
  return t;
end; $$;

-- 댓글 쓰기: 로그인·가입 완료·정지·스레드 열림·작성 간격(15초, 라이브 10초)·시간당 30개
create or replace function post_comment(p_kind text, p_key text, p_title text, p_parent bigint, p_body text) returns bigint
language plpgsql security definer set search_path = public as $$
declare t threads; v_prof profiles; v_gap interval; v_id bigint; v_parent bigint;
begin
  select * into v_prof from profiles where id = auth.uid();
  if v_prof.id is null then raise exception 'signup required'; end if;
  if v_prof.suspended_until is not null and v_prof.suspended_until > now() then raise exception 'suspended'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 or char_length(p_body) > 1000 then raise exception 'bad body'; end if;
  t := ensure_thread(p_kind, p_key, p_title);
  if (t.opens_at is not null and now() < t.opens_at) or (t.closes_at is not null and now() > t.closes_at) then raise exception 'thread closed'; end if;
  v_gap := case when t.kind = 'match_live' then interval '10 seconds' else interval '15 seconds' end;
  if exists (select 1 from comments where author_id = auth.uid() and created_at > now() - v_gap) then raise exception 'too fast'; end if;
  if (select count(*) from comments where author_id = auth.uid() and created_at > now() - interval '1 hour') >= 30 then raise exception 'hourly limit'; end if;
  -- 대댓글은 1단계: 대댓글에 단 답은 원래 부모 아래로
  if p_parent is not null then
    select coalesce(parent_id, id) into v_parent from comments where id = p_parent and thread_id = t.id;
    if v_parent is null then raise exception 'bad parent'; end if;
  end if;
  insert into comments (thread_id, parent_id, author_id, body) values (t.id, v_parent, auth.uid(), trim(p_body)) returning id into v_id;
  return v_id;
end; $$;

create or replace function edit_comment(p_id bigint, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(coalesce(p_body, ''))) = 0 or char_length(p_body) > 1000 then raise exception 'bad body'; end if;
  update comments set body = trim(p_body), edited_at = now()
    where id = p_id and author_id = auth.uid() and status = 'visible' and created_at > now() - interval '10 minutes';
  if not found then raise exception 'cannot edit'; end if;
end; $$;

create or replace function delete_comment(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update comments set status = 'deleted' where id = p_id and author_id = auth.uid() and status = 'visible';
  if not found then raise exception 'cannot delete'; end if;
end; $$;

create or replace function toggle_like(p_id bigint) returns integer
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'signup required'; end if;
  if exists (select 1 from comment_likes where comment_id = p_id and user_id = auth.uid()) then
    delete from comment_likes where comment_id = p_id and user_id = auth.uid();
    update comments set like_count = like_count - 1 where id = p_id returning like_count into v;
  else
    insert into comment_likes (comment_id, user_id) values (p_id, auth.uid());
    update comments set like_count = like_count + 1 where id = p_id returning like_count into v;
  end if;
  return v;
end; $$;

-- 신고: 1인 1회, 5건이면 자동 숨김(관리자 확인 대기)
create or replace function report_comment(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'signup required'; end if;
  insert into comment_reports (comment_id, user_id, reason) values (p_id, auth.uid(), p_reason) on conflict do nothing;
  if found then
    update comments set report_count = report_count + 1,
      status = case when report_count + 1 >= 5 and status = 'visible' then 'hidden_reports' else status end
      where id = p_id;
  end if;
end; $$;

-- 관리자
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function admin_reports() returns table (
  id bigint, thread_id bigint, thread_title text, kind text, target_key text, body text, status text,
  report_count int, author_nickname text, author_id uuid, created_at timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return query select c.id, c.thread_id, t.title, t.kind, t.target_key, c.body, c.status, c.report_count, p.nickname, c.author_id, c.created_at
    from comments c join threads t on t.id = c.thread_id left join profiles p on p.id = c.author_id
    where c.report_count > 0 or c.status in ('hidden_reports', 'hidden_admin')
    order by c.created_at desc limit 200;
end; $$;

create or replace function admin_set_comment_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_status not in ('visible', 'hidden_admin') then raise exception 'bad status'; end if;
  update comments set status = p_status where id = p_id;
end; $$;

create or replace function admin_suspend(p_user uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update profiles set suspended_until = case when p_days <= 0 then null else now() + make_interval(days => p_days) end where id = p_user;
end; $$;

-- 내 댓글 (/me)
create or replace function my_comments() returns table (id bigint, body text, status text, created_at timestamptz, thread_title text, kind text, target_key text)
language sql stable security definer set search_path = public as $$
  select c.id, case when c.status = 'deleted' then '' else c.body end, c.status, c.created_at, t.title, t.kind, t.target_key
  from comments c join threads t on t.id = c.thread_id where c.author_id = auth.uid() order by c.id desc limit 100;
$$;

-- ============================================================
-- 경기 스레드 자동 생성 (매시간): 킥오프 48시간 전에 프리뷰·라이브·리뷰 세 개를 만들어 두고 열림 시간으로 가른다
-- ============================================================
create or replace function create_match_threads() returns integer
language plpgsql security definer set search_path = public as $$
declare m record; n int := 0;
begin
  for m in select id, kickoff_at, opponent_name, is_home from matches
           where kickoff_at between now() - interval '1 day' and now() + interval '48 hours' and status not in ('POSTPONED', 'CANCELLED') loop
    insert into threads (kind, target_key, match_id, title, opens_at, closes_at) values
      ('match_preview', 'match:' || m.id, m.id, m.opponent_name || '전 프리뷰', null, m.kickoff_at),
      ('match_live', 'match:' || m.id, m.id, m.opponent_name || '전 라이브', m.kickoff_at - interval '30 minutes', m.kickoff_at + interval '3 hours'),
      ('match_review', 'match:' || m.id, m.id, m.opponent_name || '전 리뷰', m.kickoff_at + interval '2 hours', null)
    on conflict (kind, target_key) do update set opens_at = excluded.opens_at, closes_at = excluded.closes_at;
    n := n + 1;
  end loop;
  return n;
end; $$;
revoke all on function create_match_threads() from public, anon, authenticated;
select cron.schedule('create-match-threads', '7 * * * *', $$ select create_match_threads() $$);
select create_match_threads();

-- ============================================================
-- 팬 평점 (경기 후 72시간, 1~10점)
-- ============================================================
create table player_ratings (
  id          bigint generated always as identity primary key,
  match_id    bigint not null references matches (id) on delete cascade,
  player_id   bigint not null references players (id) on delete cascade,
  user_id     uuid references profiles (id) on delete set null,   -- 탈퇴하면 연결만 끊고 점수는 통계에 남김
  score       smallint not null check (score between 1 and 10),
  updated_at  timestamptz not null default now(),
  unique (match_id, player_id, user_id)
);
create index player_ratings_player_idx on player_ratings (player_id);
alter table player_ratings enable row level security;
revoke all on player_ratings from anon, authenticated;

-- 관리자가 직접 추가하는 평점 대상 (출전 기록이 없는 경기의 교체 선수 등)
create table rating_eligible (
  match_id   bigint not null references matches (id) on delete cascade,
  player_id  bigint not null references players (id) on delete cascade,
  primary key (match_id, player_id)
);
alter table rating_eligible enable row level security;
revoke all on rating_eligible from anon, authenticated;

-- 그 경기에 뛴 밀란 선수: 출전 기록 → 실제 선발 라인업 → 경기 사건(득점·카드) → 관리자 추가
create or replace function match_participants(p_match bigint) returns setof bigint
language sql stable security definer set search_path = public as $$
  select player_id from player_match_stats where match_id = p_match and participation = 'played'
  union select (x->>'player_id')::bigint from match_lineups l, jsonb_array_elements(l.players) x
        where l.match_id = p_match and l.kind = 'actual' and x->>'player_id' is not null
  union select player_id from match_events where match_id = p_match and player_id is not null and side = 'milan' and kind <> 'own_goal'
  union select player_id from rating_eligible where match_id = p_match;
$$;

create or replace function rate_player(p_match bigint, p_player bigint, p_score int) returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'signup required'; end if;
  select result, kickoff_at into m from matches where id = p_match;
  if m.result is null or now() > m.kickoff_at + interval '74 hours' then raise exception 'rating closed'; end if;
  if p_player not in (select match_participants(p_match)) then raise exception 'player did not play'; end if;
  insert into player_ratings (match_id, player_id, user_id, score) values (p_match, p_player, auth.uid(), p_score)
    on conflict (match_id, player_id, user_id) do update set score = excluded.score, updated_at = now();
end; $$;

create or replace function match_ratings(p_match bigint) returns table (player_id bigint, avg_score numeric, votes int, my_score int)
language sql stable security definer set search_path = public as $$
  select p.pid, round(avg(r.score), 1), count(r.id)::int,
         max(case when r.user_id = auth.uid() then r.score end)::int
  from match_participants(p_match) p(pid) left join player_ratings r on r.match_id = p_match and r.player_id = p.pid
  group by p.pid;
$$;

create or replace function player_rating_history(p_player bigint) returns table (match_id bigint, kickoff_at timestamptz, opponent_name text, avg_score numeric, votes int)
language sql stable security definer set search_path = public as $$
  select m.id, m.kickoff_at, m.opponent_name, round(avg(r.score), 1), count(*)::int
  from player_ratings r join matches m on m.id = r.match_id where r.player_id = p_player
  group by m.id order by m.kickoff_at;
$$;

-- ============================================================
-- 승부 예측 랭킹: 익명 예측은 그대로, 로그인 상태로 예측하면 user_id가 함께 저장된다
-- ============================================================
alter table fan_votes add column user_id uuid references profiles (id) on delete set null;
create or replace function fan_votes_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = auth.uid()) then new.user_id := auth.uid(); end if;
  return new;
end; $$;
create trigger fan_votes_user before insert or update on fan_votes for each row execute function fan_votes_user();

create view prediction_ranking as
  select p.nickname,
         sum(case when (v.choice->>'milan')::int = m.milan_goals and (v.choice->>'opp')::int = m.opponent_goals then 3
                  when sign((v.choice->>'milan')::int - (v.choice->>'opp')::int) = sign(m.milan_goals - m.opponent_goals) then 1 else 0 end)::int as points,
         count(*) filter (where (v.choice->>'milan')::int = m.milan_goals and (v.choice->>'opp')::int = m.opponent_goals)::int as exact,
         count(*)::int as predictions
  from fan_votes v join matches m on m.id = v.target_id and m.result is not null
  join profiles p on p.id = v.user_id
  where v.kind = 'score'
  group by p.nickname;
grant select on prediction_ranking to anon, authenticated;

create or replace function my_predictions() returns table (match_id bigint, opponent_name text, kickoff_at timestamptz, milan int, opp int, milan_goals int, opponent_goals int)
language sql stable security definer set search_path = public as $$
  select m.id, m.opponent_name, m.kickoff_at, (v.choice->>'milan')::int, (v.choice->>'opp')::int, m.milan_goals, m.opponent_goals
  from fan_votes v join matches m on m.id = v.target_id where v.kind = 'score' and v.user_id = auth.uid() order by m.kickoff_at desc;
$$;

-- ============================================================
-- 내 포메이션
-- ============================================================
create table saved_formations (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references profiles (id) on delete cascade,
  formation   text not null check (formation ~ '^[1-6](-[1-6]){1,4}$'),
  players     bigint[] not null check (array_length(players, 1) <= 11),
  name        text check (char_length(name) <= 30),
  created_at  timestamptz not null default now()
);
create index saved_formations_user_idx on saved_formations (user_id, created_at desc);
alter table saved_formations enable row level security;
grant select, insert, delete on saved_formations to authenticated;
create policy "own formations read" on saved_formations for select to authenticated using (user_id = auth.uid());
create policy "own formations write" on saved_formations for insert to authenticated
  with check (user_id = auth.uid() and (select count(*) from saved_formations s where s.user_id = auth.uid()) < 30);
create policy "own formations delete" on saved_formations for delete to authenticated using (user_id = auth.uid());

-- ============================================================
-- 함수 권한: 공개 키로는 아래 목록만
-- ============================================================
revoke all on function complete_signup(text, boolean, text), update_nickname(text), delete_my_account(), ensure_thread(text, text, text),
  post_comment(text, text, text, bigint, text), edit_comment(bigint, text), delete_comment(bigint), toggle_like(bigint),
  report_comment(bigint, text), is_admin(), admin_reports(), admin_set_comment_status(bigint, text), admin_suspend(uuid, int),
  my_comments(), rate_player(bigint, bigint, int), match_ratings(bigint), player_rating_history(bigint), my_predictions(),
  match_participants(bigint) from public;
grant execute on function complete_signup(text, boolean, text), update_nickname(text), delete_my_account(),
  post_comment(text, text, text, bigint, text), edit_comment(bigint, text), delete_comment(bigint), toggle_like(bigint),
  report_comment(bigint, text), is_admin(), admin_reports(), admin_set_comment_status(bigint, text), admin_suspend(uuid, int),
  my_comments(), rate_player(bigint, bigint, int), my_predictions() to authenticated;
grant execute on function match_ratings(bigint), player_rating_history(bigint) to anon, authenticated;
