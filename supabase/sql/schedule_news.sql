-- 뉴스 수집 예약 (12분마다, 매시 07·19·31·43·55분)
-- Supabase 대시보드 → SQL Editor에서 직접 실행한다. 비밀값이 들어가므로 마이그레이션에 넣지 않는다.
-- 여러 번 실행해도 된다: 비밀값이 이미 있으면 값을 갱신하고, 예약은 같은 이름으로 덮어쓴다.
-- 공식 가이드: https://supabase.com/docs/guides/functions/schedule-functions
--
-- 아래 두 자리표시를 꺾쇠(< >)까지 통째로 바꾼 뒤 전체를 실행:
--   <프로젝트 주소> : Project Settings → Data API 의 Project URL (https://....supabase.co, 끝에 / 없이)
--   <secret key>    : Project Settings → API Keys 의 sb_secret_... 키
-- (꺾쇠나 공백이 남아 있어도 아래에서 떼어 내지만, 처음부터 빼는 게 안전하다)

-- 1) Vault에 프로젝트 주소와 secret key 저장 (있으면 갱신)
do $$
declare
  v_url text := rtrim(btrim('<프로젝트 주소>', '<> '), '/');
  v_key text := btrim('<secret key>', '<> ');
begin
  if v_url not like 'https://%.supabase.co' then
    raise exception '프로젝트 주소 형식이 아닙니다: %', left(v_url, 40);
  end if;
  if v_key not like 'sb_secret_%' and v_key not like 'eyJ%' then
    raise exception 'secret key 형식이 아닙니다 (sb_secret_ 로 시작해야 함)';
  end if;

  if exists (select 1 from vault.secrets where name = 'project_url') then
    perform vault.update_secret((select id from vault.secrets where name = 'project_url'), v_url);
  else
    perform vault.create_secret(v_url, 'project_url');
  end if;

  if exists (select 1 from vault.secrets where name = 'secret_key') then
    perform vault.update_secret((select id from vault.secrets where name = 'secret_key'), v_key);
  else
    perform vault.create_secret(v_key, 'secret_key');
  end if;
end $$;

-- 2) pg_net 켜기 (이미 켜져 있으면 넘어감)
create extension if not exists pg_net with schema extensions;

-- 3) 예약 등록 (같은 이름이 있으면 덮어씀)
select cron.schedule(
  'news-rss',
  '7-59/12 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/news-rss',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) as request_id;
  $$
);

-- 4) 확인: 비밀값 두 개와 예약이 보이면 성공 (값 자체는 보여주지 않음)
select name, updated_at from vault.secrets where name in ('project_url', 'secret_key')
union all
select 'cron: ' || jobname || ' (' || schedule || ', active=' || active || ')', null from cron.job where jobname in ('news-rss', 'cleanup-job-runs');

-- 참고
-- 최근 실행 결과:  select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
-- 멈추기:          select cron.unschedule('news-rss');
