# Cloud Run Jobs + Cloud Scheduler 배포 (Windows PowerShell).
#
# 실행 전 (docs/05-deploy.md 참고):
#   1) Google Cloud CLI 설치 후  gcloud auth login
#   2) 밀란 전용 새 프로젝트를 만들고 결제 계정을 연결 (콘솔에서 직접)
#   3) 저장소 루트의 .env 에 FOOTBALL_DATA_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY, ALERT_WEBHOOK_URL 이 채워져 있을 것
#
# 실행:  powershell -ExecutionPolicy Bypass -File scripts\gcp\deploy.ps1 -ProjectId <프로젝트 ID>
# 다시 실행해도 된다 (있는 것은 건너뛰거나 갱신).

param(
  [Parameter(Mandatory = $true)][string]$ProjectId,
  [string]$Region = "europe-west8"   # 밀라노 리전. 사양서의 1티어 후보 (asia-northeast1 도 가능)
)

# gcloud는 진행 메시지를 오류 출력으로 내보내서, 실패 여부는 종료 코드로 판단한다
$ErrorActionPreference = "Continue"
$Repo = "milan"
$Image = "$Region-docker.pkg.dev/$ProjectId/$Repo/collectors:latest"
$RunSa = "milan-collector@$ProjectId.iam.gserviceaccount.com"     # 수집 작업이 쓰는 계정
$SchedSa = "milan-scheduler@$ProjectId.iam.gserviceaccount.com"  # 예약 실행이 쓰는 계정
$Root = Resolve-Path "$PSScriptRoot\..\.."

function Invoke-Gcloud {
  # 실패하면 바로 멈춘다 (뒤 단계가 엉뚱하게 이어지지 않게)
  & gcloud @args
  if ($LASTEXITCODE -ne 0) { throw "gcloud 실패 (종료 코드 $LASTEXITCODE): gcloud $($args -join ' ')" }
}

function Test-GcloudResource([scriptblock]$Check) {
  # 리소스가 이미 있으면 true (없을 때 나는 오류 메시지는 숨김)
  try { & $Check 2>$null | Out-Null; return $LASTEXITCODE -eq 0 } catch { return $false }
}

Write-Host "== 1. 프로젝트 설정·API 켜기" -ForegroundColor Cyan
Invoke-Gcloud config set project $ProjectId
Invoke-Gcloud services enable run.googleapis.com cloudscheduler.googleapis.com artifactregistry.googleapis.com `
  cloudbuild.googleapis.com secretmanager.googleapis.com

Write-Host "== 2. 이미지 저장소 (오래된 이미지 자동 정리: 최근 2개만 남김)" -ForegroundColor Cyan
if (-not (Test-GcloudResource { gcloud artifacts repositories describe $Repo --location $Region })) {
  gcloud artifacts repositories create $Repo --repository-format docker --location $Region --description "Milan Hub collectors"
}
Invoke-Gcloud artifacts repositories set-cleanup-policies $Repo --location $Region `
  --policy "$Root\scripts\gcp\ar-cleanup-policy.json" --no-dry-run

Write-Host "== 3. 비밀값 (.env 에서 읽어 Secret Manager 에 저장, 화면에 출력하지 않음)" -ForegroundColor Cyan
$envMap = @{}
Get-Content "$Root\.env" | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object {
  $envMap[$Matches[1]] = ($Matches[2] -replace '\s+#.*$', '').Trim()
}
foreach ($name in @("FOOTBALL_DATA_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "ALERT_WEBHOOK_URL", "ODDS_API_KEY")) {
  $value = $envMap[$name]
  if (-not $value) { Write-Host "  $name 비어 있음 — 건너뜀 (알림 주소가 없으면 로그만 남김)"; continue }
  $secret = $name.ToLower().Replace("_", "-")
  if (-not (Test-GcloudResource { gcloud secrets describe $secret })) {
    gcloud secrets create $secret --replication-policy automatic | Out-Null
  }
  # 값이 그대로면 새 버전을 만들지 않는다 (비밀값 버전은 월 6개까지 무료)
  $current = $null
  try { $current = (gcloud secrets versions access latest --secret $secret 2>$null) -join "`n" } catch { }
  if ($current -eq $value) { Write-Host "  $secret 그대로 (새 버전 안 만듦)"; continue }
  $tmp = New-TemporaryFile
  [IO.File]::WriteAllText($tmp, $value)   # 줄바꿈 없이 값만
  gcloud secrets versions add $secret --data-file $tmp | Out-Null
  Remove-Item $tmp
  # 예전 버전은 지워서 무료 개수 안에 둔다 (작업은 늘 latest를 읽음)
  $old = gcloud secrets versions list $secret --filter "state!=DESTROYED" --sort-by "~createTime" --format "value(name)" | Select-Object -Skip 1
  foreach ($v in $old) { gcloud secrets versions destroy $v --secret $secret --quiet | Out-Null }
  Write-Host "  $secret 저장"
}

Write-Host "== 4. 서비스 계정·권한" -ForegroundColor Cyan
foreach ($sa in @(@("milan-collector", "Milan Hub 수집 작업"), @("milan-scheduler", "Milan Hub 예약 실행"))) {
  if (-not (Test-GcloudResource { gcloud iam service-accounts describe "$($sa[0])@$ProjectId.iam.gserviceaccount.com" })) {
    gcloud iam service-accounts create $sa[0] --display-name $sa[1]
  }
}
Invoke-Gcloud projects add-iam-policy-binding $ProjectId --member "serviceAccount:$RunSa" --role roles/secretmanager.secretAccessor --condition None | Out-Null
# 새 프로젝트는 Cloud Build가 쓰는 기본 계정에 빌드 권한이 없다 (소스 업로드·이미지 저장)
$ProjectNumber = gcloud projects describe $ProjectId --format "value(projectNumber)"
Invoke-Gcloud projects add-iam-policy-binding $ProjectId --member "serviceAccount:$ProjectNumber-compute@developer.gserviceaccount.com" `
  --role roles/cloudbuild.builds.builder --condition None | Out-Null

Write-Host "== 5. 이미지 빌드 (Cloud Build)" -ForegroundColor Cyan
Invoke-Gcloud builds submit $Root --tag $Image

Write-Host "== 6. Cloud Run 작업 2개" -ForegroundColor Cyan
$secrets = @("SUPABASE_URL=supabase-url:latest", "SUPABASE_SECRET_KEY=supabase-secret-key:latest", "FOOTBALL_DATA_API_KEY=football-data-api-key:latest")
if ($envMap["ALERT_WEBHOOK_URL"]) { $secrets += "ALERT_WEBHOOK_URL=alert-webhook-url:latest" }
if ($envMap["ODDS_API_KEY"]) { $secrets += "ODDS_API_KEY=odds-api-key:latest" }
$secretArg = $secrets -join ","
$jobs = @(
  @{ Name = "milan-frequent"; Args = "-m,collectors.jobs.frequent"; Timeout = "600s" },
  # Transfermarkt는 클라우드 IP를 막아서 집 PC에서 따로 돌린다 (scripts/local/register-nightly-task.ps1)
  @{ Name = "milan-nightly"; Args = "-m,collectors.jobs.nightly,--skip-transfermarkt"; Timeout = "1800s" }
)
foreach ($j in $jobs) {
  $verb = if (Test-GcloudResource { gcloud run jobs describe $j.Name --region $Region }) { "update" } else { "create" }
  # --args=-m,... 처럼 = 로 붙여야 "-m"을 gcloud 옵션으로 오해하지 않는다
  Invoke-Gcloud run jobs $verb $j.Name --region $Region --image $Image --service-account $RunSa `
    --command python "--args=$($j.Args)" --set-secrets $secretArg `
    --tasks 1 --max-retries 0 --task-timeout $j.Timeout --cpu 1 --memory 512Mi
  Invoke-Gcloud run jobs add-iam-policy-binding $j.Name --region $Region --member "serviceAccount:$SchedSa" --role roles/run.invoker | Out-Null
}

Write-Host "== 7. Cloud Scheduler (UTC 기준 cron, 정각·30분 피함)" -ForegroundColor Cyan
# milan-frequent는 매시간 깨어나 경기 시간을 보고 필요한 것만 받는다 (할 일 없으면 몇 초 만에 끝남).
# milan-nightly(선수 사진)는 예약 없이 필요할 때만 손으로:  gcloud run jobs execute milan-nightly --region $Region
$schedules = @(
  @{ Name = "milan-frequent"; Cron = "17 * * * *" }      # 매시 17분
)
if (Test-GcloudResource { gcloud scheduler jobs describe "milan-nightly-schedule" --location $Region }) {
  Invoke-Gcloud scheduler jobs delete "milan-nightly-schedule" --location $Region --quiet
}
foreach ($s in $schedules) {
  $uri = "https://run.googleapis.com/v2/projects/$ProjectId/locations/$Region/jobs/$($s.Name):run"
  $verb = if (Test-GcloudResource { gcloud scheduler jobs describe "$($s.Name)-schedule" --location $Region }) { "update" } else { "create" }
  Invoke-Gcloud scheduler jobs $verb http "$($s.Name)-schedule" --location $Region --schedule $s.Cron --time-zone "Etc/UTC" `
    --uri $uri --http-method POST --oauth-service-account-email $SchedSa
}

Write-Host ""
Write-Host "완료. 한 번 바로 돌려 보려면:" -ForegroundColor Green
Write-Host "  gcloud run jobs execute milan-frequent --region $Region --wait"
Write-Host "남은 일: 콘솔에서 예산 알림 만들기 (docs/05-deploy.md 6번)"
