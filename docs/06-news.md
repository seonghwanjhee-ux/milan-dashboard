# 6단계: 뉴스 (RSS + Gemini 요약)

## 한눈에

| 항목 | 내용 |
|---|---|
| 실행 | Supabase Edge Function `news-rss`, pg_cron이 **12분마다** (매시 07·19·31·43·55분 UTC) |
| 요약 모델 | Google Gemini `gemini-3.5-flash-lite` (무료 등급). 일시 오류 시 재시도 후 `gemini-3.6-flash` |
| 하루 양 | 수집 후 Gemini로 가는 기사 약 25~30건 → 같은 소식 묶기·중요도 필터 후 화면 10~15건 |
| 저장 | 원문 제목·링크·발행 시각·한국어 요약·주제·신뢰도·인용 기자·같은 소식 키·중요도. **기사 전문은 저장하지 않음** |
| 화면 | `/news` (주제·신뢰도 필터, 사소한 소식 보기), 대시보드 뉴스 카드 (상위 6건) |

## 소스 (`news_sources`)

기자 티어 기준: FM코리아 해외축구 밀란 탭 팬 정리글 ["AC 밀란 공신력 (2026 10/13 기준)"](https://www.fmkorea.com/10441241741). 커뮤니티 글 자체는 수집하지 않고 티어표만 참고했습니다.

| 소스 | 방식 | 소스 티어 | 밀란 거르기 | 간격 |
|---|---|---|---|---|
| AC Milan 공식 (acmilan.com 최신 뉴스) | 목록 페이지 HTML (robots.txt 허용) | 0 | — | 60분 |
| Gianluca Di Marzio | RSS `/rss` | 1 | 키워드 | 12분 |
| Fabrizio Romano (유튜브 이탈리아어 채널) | 유튜브 공식 RSS | 2 | 키워드 | 30분 |
| SempreMilan | RSS | 기사별 | — | 12분 |
| Football Italia | RSS | 기사별 | 키워드 | 12분 |
| Corriere dello Sport (밀란) | RSS | 기사별 | — | 30분 |

검토 후 제외: PianetaMilan(이적설 위주·양 많음), Milannews.it(하루 ~140건), 가제타(피드 멈춤), Sky Sport·Calciomercato.com(RSS 없음), 한국 매체 3곳(밀란 기사 0건), X 계정(자동 수집 불가).

## 처리 흐름

1. 소스마다 정해진 간격이 지났으면 읽는다. 72시간 지난 기사는 건너뛴다.
2. 전체 피드는 "Milan·rossoneri" 키워드로 거르고, 이미 저장한 주소(정규화 후 SHA-256)는 뺀다.
3. 남은 기사를 **최대 15건씩 한 번에** Gemini로 보낸다 (무료 한도 아끼기). 최근 48시간의 같은 소식 키 목록을 함께 준다.
4. Gemini가 기사마다 돌려주는 값: 밀란 기사 여부, 한국어 요약 1~3줄(기사체), 주제, **원래 출처로 인용된 기자·매체**, 공식 발표 여부, 추측성 여부, 중요도 1~5, 같은 소식 키(`종류:대상`, 예 `transfer:endrick`, `lineup:olympiacos-milan`).
5. **신뢰도** (`credibilityOf`)
   - 공식 소스(티어 0) 또는 공식 발표 기사 → 공식
   - 인용 기자가 티어표(`news_reporters`)에 있으면 0~2티어 → 유력, 3티어 → 루머
   - 소스 티어가 있으면 그에 따름
   - 그 밖에는 추측성이면 루머, 아니면 유력
6. **같은 소식 묶기**: 48시간 안에 같은 키가 있으면 신뢰도 → 티어 → 먼저 나온 순으로 하나만 대표(`is_primary`)로 남긴다. 화면은 대표만 보여주고 "같은 소식 N곳"으로 나머지 링크를 접어 둔다.
7. 밀란 기사가 아니면 요약 없이 기록만 남겨 다시 요약하지 않는다.
8. 제목·소개에 1군 선수 이름(전체 또는 4글자 이상 성)이 나오면 선수 태그를 붙인다.

## 보안·운영

- 함수는 JWT 검사를 끄고(`supabase/config.toml`), `apikey` 헤더가 프로젝트 secret key인지 직접 확인한다. 키 없는 호출·틀린 키는 401 (확인함).
- 예약은 [supabase/sql/schedule_news.sql](../supabase/sql/schedule_news.sql)을 SQL Editor에서 실행해 등록 (Vault에 프로젝트 주소·secret key 저장). 비밀값이 들어가서 마이그레이션에 넣지 않았다. 여러 번 실행해도 안전하다.
- Gemini 키는 Edge Function 비밀값 `GEMINI_API_KEY` (대시보드 Edge Functions → Secrets).
- Gemini 무료 등급은 보낸 내용(공개 뉴스 제목·소개)이 구글 제품 개선에 쓰일 수 있다. 하루 한도는 AI Studio에서만 확인 가능.
- 90일 지난 `job_runs`는 매일 UTC 20:17(KST 05:17)에 pg_cron이 지운다 (마이그레이션).

## 검증 (2026-11-26)

- 함수 단위 테스트 10개 (피드·유튜브·공식 목록 파싱, 주소 정규화, 기자 찾기, 신뢰도 규칙, 대표 고르기, 응답 정리, 선수 태그)
- 실제 피드 6곳: 24시간 기사 189건 읽음 → 밀란 기사 27건이 Gemini 대상
- 실제 기사 12건 시험: 처음엔 경기 관련 9건이 한 덩어리로 묶여 지시를 "같은 내용" 단위로 고침 → 7개 소식으로 정리
- 배포 후 두 번 실행: 30건 저장, 대표 17건, 화면 기본 13건. 신뢰도 공식 4·유력 11·루머 2. 묶인 소식 예: 경기 전망 8건→1건, 라인업 3건→1건
- 고친 문제: Edge Function 비밀값에 잘못된 키가 들어가 실패(대시보드에서 다시 입력), 없는 `language` 칸에 저장하려던 버그, 기사 작성자를 인용 기자로 잡던 지시, "~다/~습니다" 문체 섞임, 가제타 약칭 `GdS` 별칭 추가(`news_reporters` 데이터 직접 수정)

## 로컬 점검

```bash
deno test --allow-read supabase/functions/news-rss/lib_test.ts
deno run --allow-net --allow-env --allow-read scripts/news_dry.ts
```

`news_dry.ts`는 DB에 쓰지 않고 실제 피드를 읽어 걸러지는 양을 보여주며, `.env`에 `GEMINI_API_KEY`가 있으면 12건을 요약해 출력한다.

배포: `npx.cmd supabase@2.122.1 functions deploy news-rss --use-api` (Docker 불필요)
