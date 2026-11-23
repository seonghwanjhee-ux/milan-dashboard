-- 유로파리그·코파 이탈리아처럼 football-data 무료 등급에 없는 대회 경기를
-- Transfermarkt 일정 페이지로 보충하기 위한 칸.

-- Transfermarkt 경기 번호. 보충 경기의 열쇠이고, 세리에A 경기에도 연결해 둔다
-- (경기별 선수 기록을 Transfermarkt에서 받을 때 씀).
alter table matches add column tm_match_id bigint unique;

-- 날짜만 정해지고 킥오프 시각이 미정인 경기. kickoff_at은 그날 현지 0시로 두고 화면에서 "시간 미정" 표시.
alter table matches add column kickoff_time_tbd boolean not null default false;
