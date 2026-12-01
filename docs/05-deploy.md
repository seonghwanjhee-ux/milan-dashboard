# 5단계: 수집기 예약 실행 (Cloud Run Jobs + Cloud Scheduler)

2026-11-30 배포 완료 (프로젝트 `milan-hub-516301`, 리전 `europe-west8`).

| 작업 | 어디서 | 하는 일 | 예약 | KST |
|---|---|---|---|---|
| `milan-frequent` | Cloud Run | 매시간 깨어나 지금 필요한 것만 받는다 (`collectors/jobs/frequent.py`의 `plan()`): 세리에A·밀란 경기 끝난 직후 결과·순위·득점, (ESPN 출전시간은 bot User-Agent 403 차단으로 `ESPN_ENABLED = False`), 경기 뒤 하루 동안 3시간마다 위키백과, 킥오프 4시간 전 배당, 매일 06시대 전체(환율·Understat·매달 1일 엠블럼) | `17 * * * *` (UTC) | 매시 17분 |
| `milan-nightly` | Cloud Run | 예약 없음. 새 선수 사진이 필요할 때 `gcloud run jobs execute milan-nightly --region europe-west8` | — | 손으로 |
| 부상·공식 선발 | Supabase `news-rss` | 뉴스 기사에서 부상·징계·복귀와 구단 공식 선발 명단을 뽑음 | 12분마다 | |
| Transfermarkt | 손으로 (선택) | 시장가치·계약·출전시간·경기 팀 기록 — 열려 있을 때만 | 필요할 때 | |

### Transfermarkt를 자동으로 받지 않는 이유
Google Cloud IP에는 봇 확인 화면(HTTP 202, 빈 응답)을, 집 PC에도 요청이 몰린 뒤로 CAPTCHA(HTTP 405)를 보낸다 (2026-11-30 확인).
봇 확인은 우회하지 않는다는 원칙이라, 자주 바뀌는 기록은 위키백과·뉴스로 옮기고(위 표), 잘 안 바뀌는 시장가치·계약은 마지막 수집분을 쓴다.
이적시장 뒤처럼 필요할 때 Transfermarkt가 열려 있으면 이 PC에서 한 번 손으로 돌린다 (하루 요청 수를 줄여 둠):
- 한 번 실행: `powershell -ExecutionPolicy Bypass -File scripts\local\run-nightly.ps1`
- (PC를 자주 켠다면) 예약 등록: `powershell -ExecutionPolicy Bypass -File scripts\local\register-nightly-task.ps1`
- 해제: `Unregister-ScheduledTask -TaskName "Milan Hub - Transfermarkt" -Confirm:$false`
- 로그: `scripts\local\logs\` (2주치)

비용: 아래처럼 모든 항목이 무료 사용량 안이다 (2026-11-30 확인, 무료 사용량은 **결제 계정 전체**에 합산 — Vision OCR 프로젝트 사용량과 같이 센다).
그래도 결제 계정을 연결해야 쓸 수 있으니 **아래 6번 예산 알림을 꼭 만든다**.

| 서비스 | 무료 (월) | 이 프로젝트 예상 사용량 |
|---|---|---|
| Cloud Run 작업 | vCPU 240,000초 · 메모리 450,000 GiB초 | 약 1~2만 vCPU초 (매시간 실행, 할 일 없으면 10초 안쪽, 경기 날만 1~2분) |
| Cloud Scheduler | 작업 3개 (결제 계정 기준) | 2개 |
| Artifact Registry | 저장 0.5 GB | 이미지 2개 보관, 약 0.2 GB (정리 규칙 자동) |
| Cloud Build | 하루 120분 | 배포할 때만 1회 2~4분 |
| Secret Manager | 비밀값 버전 6개 | 4개 (값이 바뀔 때만 새 버전, 예전 버전은 스크립트가 삭제) |
| 로그 | 50 GiB | 수 MB |

무료를 넘는 경우: 수집 코드를 잘못 고쳐 작업이 몇 시간씩 멈추지 않고 돌거나, 같은 결제 계정의 다른 프로젝트가 무료 사용량을 많이 쓸 때.
nightly 작업은 1시간이 지나면 자동으로 끊기게 해 두었다(`--task-timeout`).

## 1. Google Cloud CLI 설치 (한 번만)
- https://cloud.google.com/sdk/docs/install 에서 Windows 설치 파일을 받아 설치
- 설치가 끝나면 새 PowerShell 창에서 로그인:

```powershell
gcloud auth login
```

## 2. 밀란 전용 프로젝트 만들기 + 결제 계정 연결 (콘솔에서 직접)
1. https://console.cloud.google.com/projectcreate 를 연다
2. 프로젝트 이름: `milan-hub` → **결제 계정** 칸에서 Vision OCR에 쓰는 결제 계정을 고른다 → 만들기
   - 이 칸이 안 보이면 만든 뒤에: 왼쪽 메뉴 ☰ → **결제** → "이 프로젝트에 결제 계정이 없음" → **결제 계정 연결** → 같은 결제 계정 선택 → 계정 설정
3. 만들어진 **프로젝트 ID**(예: `milan-hub-123456`, 이름과 다를 수 있음)를 적어 둔다 — 대시보드 첫 화면 "프로젝트 정보"에 있다
4. 확인: ☰ → **결제** → 내 프로젝트 탭에서 `milan-hub` 줄의 결제 계정이 채워져 있으면 끝

새 카드 등록이나 유료 가입은 필요 없다. 이미 있는 결제 계정에 프로젝트를 하나 더 붙이는 것뿐이다.

## 3. Cloud Scheduler 무료 개수 확인
Scheduler는 **결제 계정 하나당 작업 3개까지 무료**다. 이번에 2개를 쓰니, 같은 결제 계정의 다른 프로젝트(Vision OCR)에 Scheduler 작업이 2개 이상 있으면 유료가 된다.

```powershell
gcloud scheduler jobs list --project <Vision OCR 프로젝트 ID> --location <그 프로젝트 리전>
```

## 4. 알림 받을 곳 (선택, 추천)
수집이 실패하면 메시지를 받을 Discord 웹훅 주소를 `.env`의 `ALERT_WEBHOOK_URL`에 넣는다.
- Discord 서버 → 채널 설정 → 연동 → 웹후크 → 새 웹후크 → URL 복사
- 비워 두면 알림 없이 기록만 남는다.

## 5. 배포 스크립트 실행
저장소 루트에서 (`.env`가 채워져 있어야 함):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\gcp\deploy.ps1 -ProjectId <프로젝트 ID>
```

스크립트가 하는 일:
1. 필요한 API 켜기 (Cloud Run, Scheduler, Artifact Registry, Cloud Build, Secret Manager)
2. 이미지 저장소 만들기 + **오래된 이미지 자동 정리**(최근 2개만 남기고 7일 지난 것 삭제)
3. `.env`의 비밀값을 Secret Manager에 저장 (이미지·저장소에는 들어가지 않음)
4. 작업용·예약용 서비스 계정과 최소 권한
5. Cloud Build로 이미지 빌드
6. Cloud Run 작업 2개 만들기
7. Scheduler 예약 2개 만들기

끝나면 한 번 바로 돌려서 확인:

```powershell
gcloud run jobs execute milan-frequent --region europe-west8 --wait
```

사이트 헤더의 "갱신" 시각이 바뀌면 성공이다. 실패하면 Cloud Run 콘솔의 작업 로그를 본다.
특히 **Transfermarkt가 클라우드 IP를 막는지** 이때 처음 확인된다. 막히면(`blocked`) 야간 작업만 로컬 PC 예약 실행으로 돌리는 방법으로 바꾼다.

## 6. 예산 알림 (콘솔에서 직접)
- https://console.cloud.google.com/billing → 결제 계정 → **예산 및 알림** → 예산 만들기
- 범위: 밀란 프로젝트만 / 금액: **₩1,000** / 알림: **50%, 100%** → 이메일로 받기
- 예산은 사용을 막지 않고 알려주기만 한다. 알림이 오면 Scheduler를 일시중지하고 원인을 본다:

```powershell
gcloud scheduler jobs pause milan-frequent-schedule --location europe-west8
```

## 바꾸고 싶을 때
- 수집 코드를 고친 뒤 다시 배포: 같은 스크립트를 다시 실행 (이미지 빌드 → 작업 갱신)
- 비밀값만 바꿀 때(키 교체 등): `.env`를 고치고 스크립트를 다시 실행하면 새 버전이 저장된다
