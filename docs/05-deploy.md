# 5단계: 수집기 예약 실행 (Cloud Run Jobs + Cloud Scheduler)

지금은 수집기를 로컬에서 손으로 돌리고 있다. 이 단계를 마치면 하루 5번 자동으로 돈다.

| 작업 | 하는 일 | 예약 (UTC) | KST |
|---|---|---|---|
| `milan-frequent` | 일정·결과·순위, 유로파리그 순위, Understat 복구 확인 | `17 */6 * * *` | 03:17 · 09:17 · 15:17 · 21:17 |
| `milan-nightly` | 스쿼드·부상·선수 기록·라인업·팀 기록, 월요일 선수 사진, 1일 엠블럼 | `23 19 * * *` | 04:23 |

비용: 짧게 도는 작업이라 무료 사용량 안에서 끝날 것으로 예상한다. 그래도 결제 계정을 연결해야 쓸 수 있으니 **아래 6번 예산 알림을 꼭 만든다**.

## 1. Google Cloud CLI 설치 (한 번만)
- https://cloud.google.com/sdk/docs/install 에서 Windows 설치 파일을 받아 설치
- 설치가 끝나면 새 PowerShell 창에서 로그인:

```powershell
gcloud auth login
```

## 2. 밀란 전용 프로젝트 만들기 (콘솔에서 직접)
- https://console.cloud.google.com/projectcreate → 이름 예: `milan-hub` → 만들기
- 왼쪽 메뉴 **결제** → 이 프로젝트에 기존 결제 계정(Vision OCR 쓰는 계정)을 연결
- 만들어진 **프로젝트 ID**(예: `milan-hub-123456`)를 적어 둔다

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
