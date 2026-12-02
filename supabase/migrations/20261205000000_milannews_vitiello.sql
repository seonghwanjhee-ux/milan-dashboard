-- Antonio Vitiello(MilanNews.it 편집장)를 최상위 기자로, MilanNews.it를 뉴스 소스로 추가 (2026-12-02 요청)
-- RSS에 작성자 칸이 없어 매체 티어는 비워 두고, 기사마다 인용한 기자(Vitiello·MilanNews 별칭 → 티어 1)로 신뢰도를 정한다.
-- 다른 매체 발언을 옮긴 기사(Bild 인터뷰 등)는 그 출처 기준이라 Vitiello 티어가 붙지 않는다.
update news_reporters
  set tier = 1,
      aliases = array['Vitiello', 'Antonio Vitiello', 'MilanNews', 'MilanNews.it', 'Milannews.it', 'MN'],
      note = 'MilanNews.it 편집장 · 밀란 내부 소식 최우선'
  where name = 'Antonio Vitiello';

-- 자체 취재 기사의 대표 기자: 기사에 인용 출처가 없으면 이 기자의 기사로 본다
alter table news_sources add column house_reporter text references news_reporters (name) on update cascade on delete set null;
update news_sources set house_reporter = 'Gianluca Di Marzio' where name = 'Gianluca Di Marzio';

insert into news_sources (name, feed_url, site_url, language, credibility, kind, tier, milan_filter, fetch_interval_minutes, house_reporter)
values ('MilanNews.it', 'https://www.milannews.it/rss/', 'https://www.milannews.it', 'it', 'reliable', 'rss', null, false, 12, 'Antonio Vitiello')
on conflict do nothing;
