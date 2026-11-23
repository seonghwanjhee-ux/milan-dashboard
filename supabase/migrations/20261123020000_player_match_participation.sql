-- 경기별 선수 기록에 출전 상태·교체 시각 추가 (Transfermarkt 선수별 경기 기록 기준).
-- 출전하지 않은 경기도 남겨서 "벤치", "명단 제외", "부상"을 보여줄 수 있게 한다.

-- Transfermarkt 값 그대로: played / in squad(벤치) / not in squad / injured / absent(징계 등)
alter table player_match_stats add column participation text;
alter table player_match_stats add column sub_on_minute smallint;
alter table player_match_stats add column sub_off_minute smallint;
