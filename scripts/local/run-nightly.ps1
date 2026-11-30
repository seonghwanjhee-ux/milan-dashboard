# 이 PC에서 Transfermarkt 수집만 실행 (Windows 작업 스케줄러가 매일 부른다).
# Transfermarkt는 Google Cloud IP를 막아서 이 부분만 집 PC에서 돈다. 나머지는 Cloud Run.
# .env 의 값을 이 실행에만 환경변수로 넣는다 (화면·로그에 출력하지 않음).

$ErrorActionPreference = "Continue"
$Root = Resolve-Path "$PSScriptRoot\..\.."
$LogDir = Join-Path $Root "scripts\local\logs"
New-Item -ItemType Directory -Force $LogDir | Out-Null
$Log = Join-Path $LogDir ("nightly-" + (Get-Date -Format "yyyy-MM-dd") + ".log")

Get-Content (Join-Path $Root ".env") | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object {
  [Environment]::SetEnvironmentVariable($Matches[1], ($Matches[2] -replace '\s+#.*$', '').Trim(), "Process")
}
$env:PYTHONIOENCODING = "utf-8"

Set-Location $Root
# 로그는 UTF-8로 (Windows PowerShell 5.1의 >> 는 UTF-16으로 써서 읽기 어렵다)
& (Join-Path $Root ".venv\Scripts\python.exe") -m collectors.jobs.nightly --only-transfermarkt 2>&1 |
  ForEach-Object { "$_" } | Out-File -FilePath $Log -Append -Encoding utf8
$code = $LASTEXITCODE

# 로그는 2주치만 남긴다
Get-ChildItem $LogDir -Filter "nightly-*.log" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } | Remove-Item -Force
exit $code
