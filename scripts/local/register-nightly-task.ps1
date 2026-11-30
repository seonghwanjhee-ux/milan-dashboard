# Windows 작업 스케줄러에 "Milan Hub - Transfermarkt" 작업을 등록한다 (한 번만).
#   매일 04:23 실행. 그 시각에 PC가 꺼져 있었으면 켜진 뒤 가능한 빨리 실행.
#   로그인한 동안에만 돌고(비밀번호 저장 안 함), 창은 띄우지 않는다.
# 등록:  powershell -ExecutionPolicy Bypass -File scripts\local\register-nightly-task.ps1
# 해제:  Unregister-ScheduledTask -TaskName "Milan Hub - Transfermarkt" -Confirm:$false

$Root = Resolve-Path "$PSScriptRoot\..\.."
$Runner = Join-Path $Root "scripts\local\run-nightly.ps1"
$Name = "Milan Hub - Transfermarkt"

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Runner`"" -WorkingDirectory $Root
$trigger = New-ScheduledTaskTrigger -Daily -At "04:23"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $Name -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description "Milan Hub: Transfermarkt 수집 (클라우드 IP가 막혀 이 PC에서 실행). 로그: scripts\local\logs" -Force | Out-Null
Get-ScheduledTask -TaskName $Name | Select-Object TaskName, State
