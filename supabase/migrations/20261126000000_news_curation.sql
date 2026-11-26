-- 뉴스: 공신력 있는 기자 중심 선별 + 같은 소식 묶기
-- 기자 티어 출처: FM코리아 해외축구 밀란 탭 "AC 밀란 공신력 (2026 10/13 기준)" 팬 정리글

-- 소스: 종류·티어·밀란 키워드 거르기·수집 간격
alter table news_sources add column kind text not null default 'rss'
  check (kind in ('rss', 'youtube', 'official_html'));
alter table news_sources add column tier smallint check (tier between 0 and 3);  -- null = 기사별로 판단
alter table news_sources add column milan_filter boolean not null default false;  -- 전체 피드면 밀란 기사만
alter table news_sources add column fetch_interval_minutes smallint not null default 12;
alter table news_sources add column last_fetched_at timestamptz;

-- 기자 티어 (화면에서 직접 고칠 수 있게 테이블로 둠)
create table news_reporters (
  name     text primary key,                   -- 대표 표기
  tier     numeric(2, 1) not null check (tier between 0 and 3),  -- 0 공식, 1, 1.5, 2, 3
  aliases  text[] not null default '{}',       -- 기사에 나오는 다른 표기
  note     text
);
alter table news_reporters enable row level security;
grant select on news_reporters to anon, authenticated;
create policy "public read" on news_reporters for select to anon, authenticated using (true);

-- 기사: 인용 기자, 같은 소식 키, 중요도, 대표 기사 여부
alter table news_articles add column cited_reporter text;
alter table news_articles add column story_key text;
alter table news_articles add column importance smallint check (importance between 1 and 5);
alter table news_articles add column is_primary boolean not null default true;
create index news_articles_story_idx on news_articles (story_key, published_at desc);

-- 주제에 '공식 발표' 추가
alter table news_articles drop constraint news_articles_topics_check;
alter table news_articles add constraint news_articles_topics_check
  check (topics <@ array['transfer', 'injury', 'match', 'interview', 'official', 'other']);

-- ---------------------------------------------------------------
-- 초기 데이터
-- ---------------------------------------------------------------
insert into news_sources (name, feed_url, site_url, language, credibility, kind, tier, milan_filter, fetch_interval_minutes) values
  ('AC Milan (공식)',      'https://www.acmilan.com/en/news/articles/latest', 'https://www.acmilan.com', 'en', 'official', 'official_html', 0, false, 60),
  ('Gianluca Di Marzio',   'https://www.gianlucadimarzio.com/rss',            'https://www.gianlucadimarzio.com', 'it', 'reliable', 'rss', 1, true, 12),
  ('Fabrizio Romano (YouTube IT)', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCX1em-uaFMS02Rrk_Bowyng', 'https://www.youtube.com/@FabrizioRomanoItaliano', 'it', 'reliable', 'youtube', 2, true, 30),
  ('SempreMilan',          'https://sempremilan.com/feed',                    'https://sempremilan.com', 'en', 'reliable', 'rss', null, false, 12),
  ('Football Italia',      'https://football-italia.net/feed/',               'https://football-italia.net', 'en', 'reliable', 'rss', null, true, 12),
  ('Corriere dello Sport', 'https://www.corrieredellosport.it/rss/calcio/serie-a/milan', 'https://www.corrieredellosport.it', 'it', 'reliable', 'rss', null, false, 30);

insert into news_reporters (name, tier, aliases, note) values
  ('AC Milan',              0,   array['acmilan', 'official', 'club statement', 'comunicato ufficiale'], '구단 공식'),
  ('Gianluca Di Marzio',    1,   array['Di Marzio', 'DiMarzio'], '이적시장'),
  ('Peppe Di Stefano',      1,   array['Di Stefano', 'Sky Sport Italia', 'Sky Sport'], '구단 내부 (Sky)'),
  ('Luca Bianchin',         1,   array['Bianchin', 'La Gazzetta dello Sport', 'Gazzetta'], '구단 내부 (가제타)'),
  ('Pietro Balzano Prota',  1.5, array['PBP', 'Balzano Prota', 'MilanVibes', 'Milan Vibes'], 'Milan Vibes 편집장'),
  ('Fabrizio Romano',       2,   array['Romano'], ''),
  ('Matteo Moretto',        2,   array['Moretto', 'Relevo'], ''),
  ('Antonio Vitiello',      2,   array['Vitiello', 'MilanNews', 'Milannews.it'], 'MilanNews.it 편집장'),
  ('Pietro Mazzara',        3,   array['Mazzara'], ''),
  ('Daniele Longo',         3,   array['Longo'], ''),
  ('Luca Cohen',            3,   array['Cohen'], ''),
  ('Nicolò Schira',         3,   array['Schira'], ''),
  ('Gianluigi Longari',     3,   array['Longari'], ''),
  ('Alfredo Pedullà',       3,   array['Pedulla', 'Pedullà'], '');

-- ---------------------------------------------------------------
-- 정리 작업: 90일 지난 실행 기록 삭제 (매일 KST 05:17 = UTC 20:17)
-- ---------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.schedule('cleanup-job-runs', '17 20 * * *',
  $$ delete from public.job_runs where started_at < now() - interval '90 days' $$);
