# 2단계: Supabase 스키마 설계안 (초안)

SQL 원본: [`supabase/migrations/20261112000000_core_schema.sql`](../supabase/migrations/20261112000000_core_schema.sql)

## 원칙
- 화면에서 실제로 쓰는 데이터만 테이블로 만든다. 테이블마다 SQL 주석에 쓰는 화면을 적었다.
- 계산은 하기 쉬운 곳에서 한다. 경기 결과(W/D/L)처럼 한 행으로 정해지는 값만 DB에서 자동 계산하고, 순위 변동·포지션 필터·정렬·KST 변환은 프론트엔드에서 한다.
- 이력이 필요한 값(시장가치, 순위표)은 덮어쓰지 않고 쌓는다. 시즌 누적 기록처럼 "현재 값"만 의미 있는 건 덮어쓴다.
- 시각은 UTC(`timestamptz`)로 저장하고 화면에서 KST로 바꾼다. 금액은 유로 정수, 시즌은 시작 연도(2026-27 = `2026`).

## 테이블 관계

```mermaid
erDiagram
  players ||--o{ player_source_ids : "소스별 ID"
  players ||--o{ player_season_stats : "시즌 기록"
  players ||--o{ player_season_xg : "시즌 xG"
  players ||--o{ player_match_stats : "경기별 기록"
  matches ||--o{ player_match_stats : ""
  players ||--o{ market_values : "시장가치 이력"
  players ||--o{ absences : "부상·징계"
  players ||--o{ transfers : "이적 이력"
  players ||--o{ salaries : "연봉 추정"
  news_sources ||--o{ news_articles : ""
  news_articles ||--o{ news_article_players : "선수 태그"
  players ||--o{ news_article_players : ""
```

`matches`, `standings_snapshots`, `unmapped_players`, `job_runs`는 다른 테이블과 외래키로 묶이지 않는 독립 테이블입니다.

## 테이블 목록 (16개)

| 테이블 | 담는 것 | 소스 | 쌓기/덮어쓰기 | 쓰는 화면 |
|---|---|---|---|---|
| `players` | 선수 기본 정보, 계약 만료, 한국어 이름 | Transfermarkt + 직접 입력 | 덮어쓰기 | 스쿼드 표, 계약 타임라인, 선수 상세 |
| `player_source_ids` | 소스별 선수 ID·이름 표기 | 수집기 + 직접 입력 | — | (수집기 내부) |
| `unmapped_players` | 매핑 실패한 선수 | 수집기 | — | 비공개, 직접 확인용 |
| `matches` | 밀란 경기 일정·결과·팀 xG | football-data (+ Understat) | 덮어쓰기 | 다음 경기, 폼, xG 차트 |
| `standings_snapshots` | 리그 순위표 전체 | football-data | **날짜별로 쌓기** | 순위·변동·승점 |
| `player_season_stats` | 출장·출전시간·골·도움·카드 | Transfermarkt | 덮어쓰기 | 스쿼드 표, 선수 상세 |
| `player_season_xg` | xG·xA·슈팅 | Understat (복구 대기) | 덮어쓰기 | 스쿼드 표, 핵심 지표 |
| `player_match_stats` | 경기별 선수 기록 | 3단계에서 확인 | 덮어쓰기 | 선수 상세 |
| `market_values` | 시장가치 | Transfermarkt | **평가일별로 쌓기** | 스쿼드 표, 추이 차트 |
| `absences` | 부상·징계 (현재 + 이력) | Transfermarkt | 덮어쓰기 | 결장 인원, 상태 배지, 부상 목록 |
| `transfers` | 이적 이력 | Transfermarkt | 새 건만 추가 | 선수 상세 |
| `salaries` | 연봉 추정치 | 직접 입력 | — | 선수 상세 ("추정치") |
| `news_sources` | RSS 매체 목록·기본 신뢰도 | 직접 입력 | — | 뉴스 피드 |
| `news_articles` | 원문 제목·링크·한국어 요약·태그 | RSS + Gemini | 새 건만 추가 | 뉴스 피드 |
| `news_article_players` | 기사에 언급된 선수 | Edge Function | — | 뉴스 선수 필터 |
| `job_runs` | 수집 작업 실행 이력 | 수집기·Edge Function | 쌓기 | 헤더 "마지막 갱신" |

## 설계에서 고른 것과 이유

**선수 ID 매핑 — 소스마다 한 행**
`players`에 `tm_id`, `understat_id` 같은 칸을 늘리는 대신 `player_source_ids`에 (소스, 소스 ID, 이름 표기)를 한 행씩 둡니다. API-Football 같은 소스가 생겨도 행만 추가하면 됩니다. 매칭 순서는 Transfermarkt 스쿼드를 기준으로 선수를 만들고, 다른 소스는 이름을 정규화해서(악센트·대소문자 제거) 맞춥니다. 실패하면 `unmapped_players`에 남기고, 직접 `player_source_ids`에 한 줄 넣으면 다음 수집부터 연결됩니다.

**xG를 기본 기록과 다른 테이블에**
출전시간·골은 Transfermarkt에서 매일, xG는 Understat에서 복구된 뒤에 들어옵니다. 소스와 갱신 시점이 달라서 나눴습니다. Understat이 없는 동안에도 `player_season_stats`는 정상으로 채워집니다.

**순위표는 우리 팀만이 아니라 20개 팀 전체를 저장**
순위 변동을 보려면 우리 순위만 있으면 되지만, 경기 메뉴에서 리그 순위표를 보여줄 수 있도록 전체를 저장합니다. 하루 20행이라 시즌 전체도 수천 행 수준입니다.

**부상과 징계를 한 테이블에**
"결장 예정 인원"은 부상자와 징계자를 합친 숫자라서 `absences` 하나에 `kind`로 구분합니다. 부상 사유는 원문(영어)으로 저장하고, 한국어 변환("Hamstring strain" → "햄스트링 부상")은 화면 쪽 사전에서 합니다.

**뉴스 태그**
주제 태그(이적·부상·경기·인터뷰·기타)는 값이 다섯 개뿐이라 `topics` 배열에 넣고, 선수 태그는 선수 상세와 연결되도록 `news_article_players`로 뺐습니다.

## 권한 (RLS)

| 대상 | 프론트엔드(publishable key) | 수집기·Edge Function(secret key) |
|---|---|---|
| 공개 테이블 14개 | 읽기만 | 읽기·쓰기 |
| `unmapped_players` | 접근 불가 | 읽기·쓰기 |
| `job_runs` | `job_name`, `source`, `status`, `finished_at` 네 칸만 읽기 | 읽기·쓰기 |

에러 메시지에는 내부 정보가 들어갈 수 있어서 `job_runs`는 칸 단위로 막았습니다.

## 검증
이 PC에 Postgres가 없어서 PGlite(경량 Postgres)에 마이그레이션을 적용해 28개 항목을 점검했고 모두 통과했습니다.
- 데이터: 중복 금지, 허용값 제한, 경기 결과 자동 계산, `updated_at` 자동 갱신, 같은 결장의 업서트, 선수별 최신 시장가치 조회
- 권한: anon 역할의 쓰기·수정·삭제 차단, `unmapped_players` 읽기 차단, `job_runs` 에러 메시지 읽기 차단, 모든 테이블 RLS 켜짐

### 실제 Supabase 적용 (2026-11-23)
- 프로젝트: 서울 리전, Supabase CLI 2.122.1의 `db push`로 마이그레이션 2개 적용, 테이블 16개 생성 확인
- 데이터 API로 12개 점검, 모두 통과

| 키 | 점검 | 결과 |
|---|---|---|
| publishable (프론트엔드) | `players`, `news_articles` 읽기 | ✅ 200 |
| publishable | `players` 쓰기, `matches` 수정, `news_articles` 삭제 | ✅ 차단 (401) |
| publishable | `unmapped_players` 읽기 | ✅ 차단 |
| publishable | `job_runs` 공개 칸 읽기 / 에러 메시지·전체 칸 읽기 | ✅ 200 / 차단 |
| secret (수집기) | `job_runs` 쓰기·삭제, `unmapped_players` 읽기 | ✅ 201 / 200 |

**발견한 문제와 수정**: 첫 적용 후 secret key로도 쓰기·읽기가 막혔습니다(403). 이 프로젝트는 새 테이블에 수집기 역할(`service_role`) 권한이 자동으로 붙지 않는데, 첫 마이그레이션이 이를 가정했기 때문입니다. 테스트용 PGlite가 자동 권한을 흉내 내서 미리 잡지 못했습니다.
- 권한을 명시하는 마이그레이션 `20261123000000_grant_service_role.sql`을 추가했고, 앞으로 만드는 테이블에도 같은 권한이 붙게 했습니다.
- PGlite 점검도 자동 권한 없이 돌도록 바꿨고(33개 통과), 첫 마이그레이션만 적용하면 같은 실패가 재현되는 것을 확인했습니다.

**남은 확인**: 데이터 API로 테이블을 묶어 조회하는 방식(예: 선수 + 최신 시장가치)은 4단계 화면 작업에서 확인합니다.

## 용량
무료 플랜 DB 한도는 500MB입니다. 가장 빨리 늘어나는 건 뉴스(하루 수십 건, 요약 포함 건당 1KB 안팎)와 `job_runs`(뉴스 수집 12분 간격 = 하루 120행)인데, 둘 다 1년에 수십 MB 수준입니다. `job_runs`는 90일 지난 행을 지우는 정리 작업을 6단계에서 pg_cron에 추가합니다.

## 2단계(로그인·댓글) 대비
- 댓글이 붙을 대상(`news_articles`, `matches`, `players`)은 모두 다시 쓰이지 않는 정수 ID를 갖고 있어서, 나중에 `comments` 테이블이 이 ID를 참조하면 됩니다.
- 지금은 프론트엔드 역할에서 쓰기 권한을 모두 회수했습니다. 댓글을 만들 때 `comments` 테이블에만 로그인 사용자(`authenticated`) 쓰기 권한과 "본인 글만 수정" 정책을 추가합니다.
- 회원 정보는 Supabase Auth가 관리하고, 필요하면 최소한의 `profiles` 테이블만 추가합니다.

## 결정 사항

| 날짜 | 항목 | 결정 |
|---|---|---|
| 2026-11-23 | 선수 한국어 이름 | `name_ko`를 직접 입력. 비어 있으면 영어 표기로 표시 |
| 2026-11-23 | 순위 변동 기준 | **지난 라운드 대비**. `standings_snapshots`에서 `matchday`가 다른 가장 최근 스냅샷과 비교 |
| 2026-11-23 | 이적 이력 | 선수 상세에 표시 (`transfers` 테이블 유지). 선수당 요청 1회로 0단계에서 수집 확인됨 |
| 2026-11-23 | 경기별 선수 기록 | 3단계에서 Transfermarkt 선수별 경기 기록을 확인. 안 되면 Understat 복구 때까지 비워 둠 |
| 2026-11-23 | 경기별 선수 기록 (구현) | Transfermarkt 선수별 경기 기록 JSON. 출전하지 않은 경기도 저장하도록 `player_match_stats`에 `participation`, `sub_on_minute`, `sub_off_minute` 추가 (`20261123020000_player_match_participation.sql`) |
| 2026-11-23 | 유로파리그·코파 경기 | Transfermarkt 일정으로 보충. `matches`에 `tm_match_id`(고유), `kickoff_time_tbd` 추가 (`20261123010000_matches_tm_supplement.sql`) |
