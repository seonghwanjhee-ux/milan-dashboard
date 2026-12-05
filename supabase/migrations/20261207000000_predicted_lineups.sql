-- 예상 라인업을 매체별로 (MilanNews.it 4-4-1-1, Sky Sport 3-4-2-1 처럼 매체마다 다르다)
-- 실제 선발은 그대로 match_lineups(kind = 'actual')에 둔다
create table predicted_lineups (
  match_id     bigint not null references matches (id) on delete cascade,
  outlet       text not null,                          -- 매체 (Sky Sport, MilanNews.it …)
  formation    text,
  players      jsonb not null,                         -- [{player_id, name, shirt, x, y, captain}]
  source_name  text not null,                          -- 화면 표시 (기자 · 매체)
  source_url   text,
  article_id   bigint references news_articles (id) on delete set null,
  updated_at   timestamptz not null default now(),
  primary key (match_id, outlet)
);

alter table predicted_lineups enable row level security;
grant select on predicted_lineups to anon, authenticated;
create policy "public read" on predicted_lineups for select to anon, authenticated using (true);

-- 지금까지의 예상 라인업 옮기기 ("기자 · 매체" 표기면 매체만 outlet 으로)
insert into predicted_lineups (match_id, outlet, formation, players, source_name, source_url, article_id, updated_at)
select match_id,
       case when position(' · ' in source_name) > 0 then split_part(source_name, ' · ', 2) else source_name end,
       formation, players, source_name, source_url, article_id, updated_at
from match_lineups where kind = 'predicted'
on conflict do nothing;
