# 3단계: 수집기

## 진행 상황

| 소스 | 작업 | 상태 |
|---|---|---|
| Transfermarkt | `milan-nightly` | ✅ 완료, 실제 Supabase에 적재 |
| football-data.org | `milan-frequent` | ✅ 완료 (세리에A) |
| Transfermarkt 일정 | `milan-nightly` | ✅ 완료 (유로파리그·코파 이탈리아 보충) |
| Understat | `milan-frequent` (상태 확인) | ✅ 상태 확인만. 사이트 복구 대기 |
| 경기별 선수 기록 | `milan-nightly` | ✅ 완료 (Transfermarkt, 새 경기가 끝난 날만) |

## 구조

```
collectors/
  common/
    settings.py   환경변수(.env), 현재 시즌 계산 (7월부터 새 시즌)
    http.py       요청 간 4초, 재시도 최대 2회, 403·429·봇 확인 화면은 즉시 중단
    db.py         Supabase 데이터 API 호출 (secret key)
    run_log.py    job_runs 기록, 실패·차단 시 알림
    ids.py        소스별 선수 ID ↔ 내부 player_id
  sources/transfermarkt/
    parse.py      페이지·JSON → dict (네트워크·DB 없음, 단위 테스트 대상)
    collect.py    요청 → 파싱 → 저장
  sources/football_data/
    parse.py, collect.py
  sources/understat/
    check.py      복구 여부만 확인
  jobs/
    nightly.py    milan-nightly 진입점
    frequent.py   milan-frequent 진입점
  tests/          단위 테스트 (pytest)
```

## milan-nightly (Transfermarkt)

| 순서 | 내용 | 요청 수 | 저장 |
|---|---|---|---|
| 1 | 스쿼드: 선수 정보, 계약 만료, 현재 시장가치 | 1 | `players` (빠진 선수는 1군 표시만 해제) |
| 2 | 클럽 일정 (전 대회) → 이번 시즌 대회 목록 | 1 | `matches`: football-data에 없는 대회만 추가, 세리에A·챔스는 경기 번호만 연결 |
| 3 | **대회별** 선수 기록 (세리에A·유로파리그·코파…) | 대회당 1 | `player_season_stats` (대회 코드별 행, 덮어쓰기) |
| 4 | 현재 부상·징계 | 1 | `absences` (`is_current`, 목록에서 사라지면 해제) |
| 5 | 경기별 선수 기록 | 선수당 1 (새 경기가 끝난 날·월요일만) | `player_match_stats` |
| 6 | 선수별 시장가치·이적·부상 이력 | 선수당 3 (+부상 이력 추가 쪽) | `market_values`(새 날짜만), `transfers`, `absences` |

6번은 매일 전원을 받지 않습니다. **새 선수, 시장가치가 바뀐 선수, 이력이 없는 선수**만 받고, **월요일(KST)** 에 한 번 전원을 갱신합니다. 시장가치는 1년에 몇 번만 바뀌므로 평일 요청은 대부분 3회입니다.

### 실패 처리
- 사이트가 막으면(403·429·봇 확인) 재시도하지 않고 멈춘 뒤 `blocked`로 기록하고 알림을 보냅니다.
- 선수 한 명의 이력이 실패하면 그 선수만 건너뛰고 `partial`로 기록합니다.
- 표 제목이 바뀌는 등 사이트 구조가 달라지면 엉뚱한 값을 넣지 않고 `failed`로 멈춥니다.
- 실패하면 종료 코드 1을 돌려줘서 Cloud Run에서도 실패로 보입니다.

### 첫 실행 결과 (2026-11-23, 로컬 PC)

| 항목 | 1차 | 2차 (월요일 전체 갱신) |
|---|---|---|
| 상태 | partial | success |
| 요청 | 87 | 93 |
| 소요 | 5분 45초 | 6분 8초 |
| 선수 | 36 (1군 28 + 시즌 중 떠난 선수 등 8) | 36 |
| 시장가치 이력 | 561 | 561 (중복 없음) |
| 이적 이력 | 230 | 230 |
| 부상·징계 | 221 | 277 |
| 매핑 실패 | 0 | 0 |

1차의 `partial`은 부상 이력이 2쪽 이상인 선수 4명의 1쪽만 저장했기 때문입니다. 마지막 쪽 번호를 읽어 끝까지 받도록 고친 뒤 2차에서 56건이 채워졌습니다.

### 알려진 제한
- **징계 구분**: 부상과 징계가 한 표에 섞여 있어 사유 문구("suspension", "card")로 나눕니다. 지금 밀란에 징계자가 없어 실제 표시는 아직 확인하지 못했습니다.
- **부상 이력**: 선수당 10쪽(150건)까지만 받습니다.
- **클라우드 IP**: 로컬 PC에서만 확인했습니다. Cloud Run에서 막히면 같은 명령을 로컬 PC에서 예약 실행하는 경로로 갑니다.

## milan-frequent (football-data.org + Understat 확인)

| 순서 | 내용 | 요청 수 | 저장 |
|---|---|---|---|
| 1 | 밀란 경기 목록 (일정·결과) | 1 | `matches` (`fd_match_id` 기준 갱신, xG 칸은 건드리지 않음) |
| 2 | 세리에A 순위표 20개 팀 | 1 | `standings_snapshots` (KST 날짜별 1벌, 같은 날은 최신값으로) |
| 3 | Understat 복구 여부 | 1 | `job_runs`에 `blocked`/`success`만 기록 |

- 무료 등급은 분당 10회 제한이라 요청 사이 7초를 둡니다. 한 번 실행에 football-data 요청은 2회입니다.
- Understat은 점검 중이 예상된 상태라 매번 알림을 보내지 않고, **복구를 처음 감지했을 때만** 알림을 보냅니다. 작업 성공·실패 판단에도 넣지 않습니다.

### 첫 실행 결과 (2026-11-23, 로컬 PC)
- `football_data` success: 경기 38건(끝난 경기 12), 순위표 20행, 요청 2회, 7초
- 결과 자동 계산 8승 3무 1패 → 승점 27로 순위표(4위, 27점)와 일치
- 다음 경기: 13라운드 칼리아리 원정, 2026-11-30 19:45 UTC (KST 12/1 04:45)
- 두 번 실행해도 경기 38건·순위표 20행 그대로 (중복 없음)
- `understat` blocked: 여전히 점검 페이지

## 유로파리그·코파 이탈리아 보충 (Transfermarkt 일정)

밀란은 이번 시즌 **세리에A와 유로파리그**에 나가는데, 유로파리그(EL)와 코파 이탈리아는 football-data **무료 등급에 없습니다**. 그래서 야간 작업에서 Transfermarkt 클럽 일정 페이지(요청 1회)로 보충합니다.

- **나누는 기준**: football-data가 주는 대회(세리에A·챔스)는 Transfermarkt에서 다시 넣지 않고 `tm_match_id`만 연결합니다(같은 대회 + 이탈리아 날짜 + 홈/원정). 나머지 대회는 `tm_match_id` 기준으로 추가·갱신합니다. 같은 경기가 두 번 들어가지 않습니다.
- **시각**: Transfermarkt는 이탈리아 현지 시각이라 `Europe/Rome`(여름 UTC+2, 겨울 UTC+1)으로 UTC 변환합니다. 시각이 "Unknown"이면 `kickoff_time_tbd = true`, `kickoff_at`은 현지 0시.
- **점수**: 결과는 홈:원정 순서. 세리에A 12경기를 football-data와 대조해 모두 일치함을 확인했습니다.
- **상태값**: football-data와 같게 FINISHED / TIMED(시각 확정) / SCHEDULED(시각 미정).
- **반영 시점**: 하루 1회라 목요일 밤 유로파리그 결과는 다음 날 야간 작업(KST 04:23)에 들어옵니다.

### 결과 (2026-11-23)
- 경기 47개: 세리에A 38, 유로파리그 8, 코파 이탈리아 1 (16강 몬차전)
- 세리에A 38경기 모두 `tm_match_id` 연결. football-data 작업을 다시 돌려도 연결 유지
- 유로파리그 1승 3패, 득실 4:7 — Transfermarkt 시즌 기록과 일치
- 다음 경기가 세리에A 칼리아리전이 아니라 **유로파리그 올림피아코스 원정 (KST 11/27 02:45)** 으로 바로잡힘

## 대회별 선수 기록 (2026-11-23 추가)

- 2번 일정 페이지의 대회 상자 제목 링크(`/wettbewerb/IT1/…`)에서 Transfermarkt 대회 코드를 읽어, 이번 시즌 밀란이 나가는 대회를 자동으로 정합니다. 지금은 세리에A(`IT1`→`SA`), 유로파리그(`EL`→`EL`), 코파 이탈리아(`CIT`→`CI`).
- 대회마다 `/leistungsdaten/…/reldata/{대회}&{시즌}` 페이지를 받아 `player_season_stats`에 대회 코드별로 저장합니다.
- **총계는 저장하지 않습니다.** 대회별 합이 Transfermarkt 전체 대회 표와 일치하는지 선수 36명 × 9개 항목을 대조해 모두 같음을 확인했고(출장 255 = 191 + 64 + 0, 골 30, 출전시간 15,772분), 화면에서 더해 씁니다. 같은 숫자를 두 군데 두지 않아서 어긋날 일이 없습니다.
- xG는 Understat이 리그만 제공하므로 세리에A에만 있습니다.

## 경기별 선수 기록 (2026-11-23 추가)

- **소스**: Transfermarkt 선수 기록 페이지의 표는 브라우저가 `/ceapi/performance-game/{선수}` JSON을 불러와 그립니다. 이 JSON을 직접 받습니다. 화면에 보이는 숫자와 같은 데이터입니다.
- **거르기**: 커리어 전체·대표팀 경기가 함께 오므로 이번 시즌(`seasonId`)과 밀란(구단 5) 경기만 남기고, `gameId`를 `matches.tm_match_id`로 연결합니다.
- **받는 때**: 끝난 경기 중 기록이 없는 경기가 있을 때, 또는 월요일(정정 반영)에만 1군 전원을 받습니다. gzip 전송이라 커리어가 가장 긴 선수도 76KB, 1군 전체 1~2MB 정도입니다. 경기가 주 2~3회라 그 다음 새벽에만 요청 28회가 생깁니다.
- **저장**: 출전하지 않은 경기도 남깁니다. `participation`(출전·벤치·명단 제외·부상·결장·타 팀 소속), 선발 여부, 출전시간, 교체 투입·아웃 분, 골, 도움, 경고, 퇴장. xG·xA 칸은 보내지 않아 Understat 값을 덮어쓰지 않습니다.
- **마이그레이션**: `20261123020000_player_match_participation.sql` (칸 3개 추가)

### 결과 (2026-11-23)
- 요청 28회, 109초. 28명 × 16경기 중 444건 저장, 연결 안 된 경기 0
- **경기별 합 = 시즌 기록**: 84개 (선수, 대회) × 6항목(출장·출전시간·골·도움·경고·퇴장) 모두 일치. 출장 255 = 시즌 기록 출장 255
- 출전 상태: 출전 255, 벤치 103, 부상 55, 명단 제외 21, 결장 6, 타 팀 소속 4

## 실행 방법

저장소 루트에서 (`.env`에 `SUPABASE_URL`, `SUPABASE_SECRET_KEY` 필요):

```bash
.venv/Scripts/python.exe -m collectors.jobs.nightly
```

`.env`에 `FOOTBALL_DATA_API_KEY`도 필요:

```bash
.venv/Scripts/python.exe -m collectors.jobs.frequent
```

테스트:

```bash
.venv/Scripts/python.exe -m pytest collectors/tests -q
```
