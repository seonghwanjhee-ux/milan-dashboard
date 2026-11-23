# 3단계: 수집기

## 진행 상황

| 소스 | 작업 | 상태 |
|---|---|---|
| Transfermarkt | `milan-nightly` | ✅ 완료, 실제 Supabase에 적재 |
| football-data.org | `milan-frequent` | API 키 대기 |
| Understat | `milan-frequent` (상태 확인) | 사이트 복구 대기 |
| 경기별 선수 기록 | — | football-data 경기 목록이 생긴 뒤 Transfermarkt에서 확인 |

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
  jobs/
    nightly.py    milan-nightly 진입점
  tests/          단위 테스트 (pytest)
```

## milan-nightly (Transfermarkt)

| 순서 | 내용 | 요청 수 | 저장 |
|---|---|---|---|
| 1 | 스쿼드: 선수 정보, 계약 만료, 현재 시장가치 | 1 | `players` (빠진 선수는 1군 표시만 해제) |
| 2 | 세리에A 선수 기록 | 1 | `player_season_stats` (덮어쓰기) |
| 3 | 현재 부상·징계 | 1 | `absences` (`is_current`, 목록에서 사라지면 해제) |
| 4 | 선수별 시장가치·이적·부상 이력 | 선수당 3 (+부상 이력 추가 쪽) | `market_values`(새 날짜만), `transfers`, `absences` |

4번은 매일 전원을 받지 않습니다. **새 선수, 시장가치가 바뀐 선수, 이력이 없는 선수**만 받고, **월요일(KST)** 에 한 번 전원을 갱신합니다. 시장가치는 1년에 몇 번만 바뀌므로 평일 요청은 대부분 3회입니다.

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

## 실행 방법

저장소 루트에서 (`.env`에 `SUPABASE_URL`, `SUPABASE_SECRET_KEY` 필요):

```bash
.venv/Scripts/python.exe -m collectors.jobs.nightly
```

테스트:

```bash
.venv/Scripts/python.exe -m pytest collectors/tests -q
```
