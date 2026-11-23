-- 수집기·Edge Function이 쓰는 secret key(service_role)에 쓰기 권한 부여.
-- service_role은 RLS를 건너뛰지만 테이블 권한 자체는 따로 있어야 함.
-- 이 프로젝트는 새 테이블에 권한이 자동으로 붙지 않아서 명시적으로 줌.

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- 앞으로 마이그레이션으로 만드는 테이블에도 같은 권한이 붙도록.
-- (프론트엔드용 anon·authenticated 권한은 테이블마다 따로 명시)
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
