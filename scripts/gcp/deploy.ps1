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

$ErrorActionPreference = "Stop"
$Repo = "milan"
$Image = "$Region-docker.pkg.dev/$ProjectId/$Repo/collectors:latest"
$RunSa = "milan-collector@$ProjectId.iam.gserviceaccount.com"     # 수집 작업이 쓰는 계정
$SchedSa = "milan-scheduler@$ProjectId.iam.gserviceaccount.com"  # 예약 실행이 쓰는 계정
$Root = Resolve-Path "$PSScriptRoot\..\.."

function Test-GcloudResource([scriptblock]$Check) {
  # 리소스가 이미 있으면 true (없을 때 나는 오류 메시지는 숨김)
  try { & $Check 2>$null | Out-Null; return $LASTEXITCODE -eq 0 } catch { return $false }
}

Write-Host "== 1. 프로젝트 설정·API 켜기" -ForegroundColor Cyan
gcloud config set project $ProjectId
gcloud services enable run.googleapis.com cloudscheduler.googleapis.com artifactregistry.googleapis.com `
  cloudbuild.googleapis.com secretmanager.googleapis.com

Write-Host "== 2. 이미지 저장소 (오래된 이미지 자동 정리: 최근 2개만 남김)" -ForegroundColor Cyan
if (-not (Test-GcloudResource { gcloud artifacts repositories describe $Repo --location $Region })) {
  gcloud artifacts repositories create $Repo --repository-format docker --location $Region --description "Milan Hub collectors"
}
gcloud artifacts repositories set-cleanup-policies $Repo --location $Region `
  --policy "$Root\scripts\gcp\ar-cleanup-policy.json" --no-dry-run

Write-Host "== 3. 비밀값 (.env 에서 읽어 Secret Manager 에 저장, 화면에 출력하지 않음)" -ForegroundColor Cyan
$envMap = @{}
Get-Content "$Root\.env" | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object {
  $envMap[$Matches[1]] = ($Matches[2] -replace '\s+#.*$', '').Trim()
}
foreach ($name in @("FOOTBALL_DATA_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "ALERT_WEBHOOK_URL")) {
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
gcloud projects add-iam-policy-binding $ProjectId --member "serviceAccount:$RunSa" --role roles/secretmanager.secretAccessor --condition None | Out-Null

Write-Host "== 5. 이미지 빌드 (Cloud Build)" -ForegroundColor Cyan
gcloud builds submit $Root --tag $Image

Write-Host "== 6. Cloud Run 작업 2개" -ForegroundColor Cyan
$secrets = @("SUPABASE_URL=supabase-url:latest", "SUPABASE_SECRET_KEY=supabase-secret-key:latest", "FOOTBALL_DATA_API_KEY=football-data-api-key:latest")
if ($envMap["ALERT_WEBHOOK_URL"]) { $secrets += "ALERT_WEBHOOK_URL=alert-webhook-url:latest" }
$secretArg = $secrets -join ","
$jobs = @(
  @{ Name = "milan-frequent"; Module = "collectors.jobs.frequent"; Timeout = "600s" },
  @{ Name = "milan-nightly"; Module = "collectors.jobs.nightly"; Timeout = "3600s" }
)
foreach ($j in $jobs) {
  $verb = if (Test-GcloudResource { gcloud run jobs describe $j.Name --region $Region }) { "update" } else { "create" }
  gcloud run jobs $verb $j.Name --region $Region --image $Image --service-account $RunSa `
    --command python --args "-m,$($j.Module)" --set-secrets $secretArg `
    --tasks 1 --max-retries 0 --task-timeout $j.Timeout --cpu 1 --memory 512Mi
  gcloud run jobs add-iam-policy-binding $j.Name --region $Region --member "serviceAccount:$SchedSa" --role roles/run.invoker | Out-Null
}

Write-Host "== 7. Cloud Scheduler (UTC 기준 cron, 정각·30분 피함)" -ForegroundColor Cyan
$schedules = @(
  @{ Name = "milan-frequent"; Cron = "17 */6 * * *" },   # KST 03:17 / 09:17 / 15:17 / 21:17
  @{ Name = "milan-nightly"; Cron = "23 19 * * *" }      # KST 04:23
)
foreach ($s in $schedules) {
  $uri = "https://run.googleapis.com/v2/projects/$ProjectId/locations/$Region/jobs/$($s.Name):run"
  $verb = if (Test-GcloudResource { gcloud scheduler jobs describe "$($s.Name)-schedule" --location $Region }) { "update" } else { "create" }
  gcloud scheduler jobs $verb http "$($s.Name)-schedule" --location $Region --schedule $s.Cron --time-zone "Etc/UTC" `
    --uri $uri --http-method POST --oauth-service-account-email $SchedSa
}

Write-Host ""
Write-Host "완료. 한 번 바로 돌려 보려면:" -ForegroundColor Green
Write-Host "  gcloud run jobs execute milan-frequent --region $Region --wait"
Write-Host "남은 일: 콘솔에서 예산 알림 만들기 (docs/05-deploy.md 6번)"
