-- ESPN 경기 요약으로 출전시간·라인업·팀 기록을 받는다 (Transfermarkt 자동 수집 막힘, 2026-11-30)
alter table player_source_ids drop constraint player_source_ids_source_check;
alter table player_source_ids add constraint player_source_ids_source_check
  check (source in ('transfermarkt', 'understat', 'football_data', 'wikidata', 'espn'));
