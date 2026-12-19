$ErrorActionPreference = 'Stop'
$LanDir = $PSScriptRoot
$DataDir = Join-Path $LanDir 'data'
$KeyFile = Join-Path $DataDir 'admin-key.txt'
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
if (-not (Test-Path $KeyFile)) {
  $Bytes = New-Object byte[] 32
  $Rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $Rng.GetBytes($Bytes)
  $Rng.Dispose()
  $Key = [BitConverter]::ToString($Bytes).Replace('-', '').ToLowerInvariant()
  Set-Content -Path $KeyFile -Value $Key -NoNewline -Encoding ascii
}
$User = "$env:USERDOMAIN\$env:USERNAME"
icacls $KeyFile /inheritance:r /grant:r "$($User):(F)" "SYSTEM:(F)" "Administrators:(F)" | Out-Null
$Node = (Get-Command node -ErrorAction Stop).Source
$Server = Join-Path $LanDir 'server.mjs'
$Action = New-ScheduledTaskAction -Execute $Node -Argument "`"$Server`"" -WorkingDirectory $LanDir
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$Settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'Ligera Synergy LAN Server' -Action $Action -Trigger $Trigger -Principal $Principal -Settings $Settings -Description 'Starts the local Ligera Synergy signage server at Windows startup.' -Force | Out-Null
Start-ScheduledTask -TaskName 'Ligera Synergy LAN Server'
Write-Host ''
Write-Host 'Ligera Synergy LAN server is installed for automatic startup.' -ForegroundColor Green
Write-Host 'It will start at Windows boot, before a user signs in.'
Write-Host "Admin key saved at: $KeyFile"
Write-Host 'Admin key (store securely):' -ForegroundColor Yellow
Get-Content $KeyFile
Write-Host 'Open http://localhost:8787/ from this PC to manage signage.'
Write-Host 'Keep the PC awake and connected to the same LAN as the TVs.'
