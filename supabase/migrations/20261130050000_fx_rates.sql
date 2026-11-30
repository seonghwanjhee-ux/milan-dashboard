-- 환율 (유럽중앙은행 ECB 기준 환율, 1 EUR당). 연봉을 PL식 주급(파운드)·원화로 바꿔 보여줄 때 쓴다.
-- ECB는 영업일마다 한 번(중부유럽 16시 무렵) 발표한다. milan-frequent 에서 받는다.
create table fx_rates (
  currency   text primary key,          -- GBP, KRW, USD
  rate       numeric(12, 5) not null,   -- 1 EUR = rate
  rate_date  date not null,             -- ECB 발표 기준일
  updated_at timestamptz not null default now()
);

alter table fx_rates enable row level security;
grant select on fx_rates to anon, authenticated;
create policy "public read" on fx_rates for select to anon, authenticated using (true);
