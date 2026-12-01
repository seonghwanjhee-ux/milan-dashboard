# [PROJECT_NAME]

AC밀란 경기·선수 스탯·부상·계약·시장가치·뉴스를 한국어로 한 화면에 모은 **비영리 팬 대시보드**입니다. 구단과 무관합니다.

- **사이트**: https://milan-dashboard-alpha.vercel.app (Vercel)
- **저장소**: https://github.com/seonghwanjhee-ux/milan-dashboard

> 작성 중인 문서입니다. 단계가 진행되면서 채워집니다.

## 진행 상황

| 단계 | 내용 | 상태 |
|---|---|---|
| 0 | 수집 가능성 검증 | ✅ 완료 — [결과](docs/00-feasibility.md) |
| 1 | 저장소·폴더 구조 | ✅ 완료 |
| 2 | Supabase 스키마 | ✅ 완료 — [설계안·검증](docs/02-schema.md) |
| 3 | 수집기 | 진행 중 — Transfermarkt·football-data(순위·득점 순위·상대 전적·리그 전체 결과)·위키백과(유로파 순위)·Wikimedia(사진) ([상세](docs/03-collectors.md)) |
| 4 | 화면 | 진행 중 — 홈·스쿼드·경기·통계·뉴스·내 포메이션, 익명 팬 투표 ([상세](docs/04-web.md), [다음 작업](docs/07-next-steps.md)) |
| 5 | Cloud Run Jobs·예약 실행 | ✅ 배포 완료 (2026-11-30) — Transfermarkt 차단으로 시즌 기록은 위키백과·뉴스로 ([상세](docs/05-deploy.md)) |
| 6 | 뉴스 RSS·요약 | 완료 — Gemini 요약, 12분 예약 ([상세](docs/06-news.md)) |
| 7 | Vercel 배포 | ✅ 완료 — main에 올리면 자동 배포 |

## 아키텍처

```mermaid
flowchart LR
  subgraph Sources[데이터 소스]
    FD[football-data.org<br/>일정·결과·순위]
    TM[Transfermarkt<br/>스쿼드·계약·시장가치·부상·선수 기록]
    US[Understat<br/>xG · 현재 다운, 복구 대기]
    RSS[뉴스 RSS]
  end
  subgraph GCP[Google Cloud · 밀란 전용 프로젝트]
    SCH[Cloud Scheduler] --> JOB[Cloud Run Jobs<br/>Python 수집기]
  end
  subgraph SB[Supabase]
    DB[(PostgreSQL)]
    CRON[pg_cron] --> EF[Edge Function<br/>RSS 수집 + Gemini 요약]
  end
  FD & TM & US --> JOB --> DB
  RSS --> EF --> DB
  DB -- 읽기 전용 --> WEB[Next.js · Vercel]
  LOCAL[로컬 PC 실행<br/>Transfermarkt 차단 시 대안] -.-> DB
```

## 예약 실행 (계획)

cron 표현식은 UTC 기준이고, 화면 표시는 모두 KST입니다.

| 작업 | 실행기 | 내용 | cron (UTC) | KST |
|---|---|---|---|---|
| `milan-frequent` | Cloud Scheduler | 매시간 깨어나 경기 시간을 보고 필요한 것만: 경기 끝난 직후 결과·순위·득점 순위, 밀란 경기 뒤 위키백과 시즌 기록 (ESPN 출전시간은 403 차단으로 꺼 둠, 2026-12-01), 킥오프 전 배당, 매일 아침 전체(환율·Understat 확인 포함) | `17 * * * *` | 매시 17분 (할 일 없으면 몇 초 만에 끝남) |
| `milan-nightly` | 예약 없음 (손으로) | 사진 없는 선수 사진 받기 (`--skip-transfermarkt`), 이 PC에서 Transfermarkt 시장가치·계약 (`--only-transfermarkt`) | — | 필요할 때 |
| `news-rss` (추가) | pg_cron → Edge Function | 뉴스에서 부상·징계·복귀, 구단 공식 선발 명단 추출 | 위와 같음 | |
| Transfermarkt | 손으로 (선택) | 시장가치·계약·출전시간 — 자동 수집이 막혀 열려 있을 때만 ([이유](docs/05-deploy.md)) | 필요할 때 | |
| `news-rss` | pg_cron → Edge Function | 뉴스 RSS 수집·Gemini 요약·기사 속 예상 라인업 | `7-59/12 * * * *` | 12분마다 (매시 07·19·31·43·55분, KST도 같은 분) |
| `cleanup-job-runs` | pg_cron | 90일 지난 실행 기록 삭제 | `17 20 * * *` | 매일 05:17 |

## 폴더 구조

```
web/            Next.js 프론트엔드 (Vercel 루트)
collectors/     Python 수집기 (Cloud Run Jobs)
  common/       HTTP·DB·실행 기록·선수 ID 매핑
  sources/      소스별 수집 모듈 (football_data, understat, transfermarkt, wikimedia)
  jobs/         예약 작업 1개 = 파일 1개
  scripts/      따로 돌리는 스크립트 (선수 사진 수집·교체)
supabase/       마이그레이션, Edge Function, 시드 데이터
scripts/probe/  0단계 검증 스크립트
docs/           검증 결과, 설계 문서
```

## 환경변수

`.env.example`을 참고하세요. 비밀값은 저장소에 커밋하지 않습니다.

| 이름 | 쓰는 곳 | 설명 |
|---|---|---|
| `FOOTBALL_DATA_API_KEY` | 수집기 | football-data.org 무료 키 |
| `SUPABASE_URL` | 수집기 | Supabase 프로젝트 주소 |
| `SUPABASE_SECRET_KEY` | 수집기 | 쓰기 권한 키 (프론트엔드에 넣지 않음) |
| `ALERT_WEBHOOK_URL` | 수집기 | 수집 실패 알림 |
| `GEMINI_API_KEY` | Edge Function 비밀값 (대시보드 Edge Functions → Secrets) | 뉴스 요약 (Gemini 무료 등급) |
| `NEXT_PUBLIC_SUPABASE_URL` | 프론트엔드 | Supabase 프로젝트 주소 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 프론트엔드 | 읽기 전용 공개 키 |

## 로컬 실행

### 수집기 (Python)
```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r collectors/requirements-dev.txt
```

`.env`를 채운 뒤 저장소 루트에서 실행합니다. 자세한 내용은 [docs/03-collectors.md](docs/03-collectors.md).

```bash
.venv/Scripts/python.exe -m collectors.jobs.nightly
.venv/Scripts/python.exe -m collectors.jobs.frequent
.venv/Scripts/python.exe -m pytest collectors/tests -q
```

선수 사진 (Wikidata → Wikimedia Commons → Supabase Storage `player-photos`). CC0·CC BY·CC BY-SA·퍼블릭 도메인만 저장하고, 작가·라이선스는 화면과 `/credits`에 표시합니다.

```bash
# 사진 없는 1군 선수만 (야간 작업이 월요일마다 하는 것과 같음)
.venv/Scripts/python.exe -m collectors.scripts.player_photos
# 직접 고른 Commons 파일로 교체 (선수 ID는 /players/<ID>). 교체한 사진은 잠겨서 자동 수집이 덮어쓰지 않음
.venv/Scripts/python.exe -m collectors.scripts.set_player_photo 14 "Ardon Jashari 2024.jpg"
```

구단 엠블럼 (football-data.org → Storage `team-crests`, 원본 SVG·PNG 그대로). 경기·일정·순위표의 64px 이하 아이콘으로만 쓰고, 사이트 로고·큰 장식에는 쓰지 않습니다.

```bash
.venv/Scripts/python.exe -m collectors.scripts.crests
```

배경 사진 (직접 고른 Commons 파일 → Storage `backgrounds`). `config/background_images.json`의 `images`에
`{"slug": "hero", "file": "Commons 파일명.jpg"}`처럼 적고 실행합니다. `hero`는 첫 화면 배경이고, 목록에서 빼면 화면에서도 빠집니다.

```bash
.venv/Scripts/python.exe -m collectors.scripts.backgrounds
```

### 프론트엔드
```bash
cd web
npm install
npm run dev
```

## 데이터 출처

football-data.org, Transfermarkt, Understat(복구 시), 각 뉴스 매체, Wikimedia Commons(선수·배경 사진, 자유 라이선스만). 사진 작가·라이선스는 사이트 `/credits`에 모아 표시합니다. 비영리 목적으로 낮은 빈도로 수집하고 출처를 표기합니다. 기사 전문은 저장하지 않고 요약과 원문 링크만 제공합니다.
