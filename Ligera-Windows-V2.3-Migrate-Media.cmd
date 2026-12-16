@echo off
setlocal
set "LIGERA_RUN_FILE=%~f0"
title Ligera Windows media delivery
powershell.exe -NoLogo -NoProfile -Command "$p=New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent()); if (-not $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {try {Start-Process -FilePath $env:LIGERA_RUN_FILE -Verb RunAs -ErrorAction Stop; exit 10} catch {exit 1}}"
if "%errorlevel%"=="10" exit /b 0
if errorlevel 1 goto failed
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:LIGERA_RUN_FILE); $parts=$s -split '(?m)^# POWERSHELL_PAYLOAD\r?$',2; if($parts.Count -ne 2){exit 1}; & ([ScriptBlock]::Create($parts[1]))"
set "RESULT=%errorlevel%"
echo.
pause
exit /b %RESULT%
:failed
echo Administrator permission required.
pause
exit /b 1
# POWERSHELL_PAYLOAD
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramData 'LigeraGatewayV2'
$node=Join-Path $env:ProgramFiles 'nodejs\node.exe'
$script=Join-Path $env:ProgramFiles 'LigeraGatewayV2\delivery\gateway\migrate-windows.mjs'
$origin='https://signage.bonappetitcafe.co.uk'
$ptr=[IntPtr]::Zero
try{
  if(!(Test-Path -LiteralPath $script)){throw 'Run the Media Delivery setup first.'}
  $h=Invoke-RestMethod "$origin/api/health" -TimeoutSec 15
  if(!$h.windowsMediaConfigured){throw 'Cloud migration code or Windows HTTPS configuration is not active. Existing media unchanged.'}
  $local=Invoke-RestMethod 'http://127.0.0.1:18766/delivery-health' -TimeoutSec 5
  if($local.status -ne 'ready'){throw 'Windows media companion is not running.'}
  Write-Host '1 = Copy only, verify checksum (does not switch existing screens)'
  Write-Host '2 = Switch one verified media asset; check remote playback'
  Write-Host '3 = Switch all verified media assets after testing'
  $choice=Read-Host 'Choose 1, 2 or 3'
  $mode=switch($choice){'1'{'copy'} '2'{'one'} '3'{'all'} default{throw 'Invalid selection'}}
  $secret=Read-Host 'Platform administrator password' -AsSecureString
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $login=Invoke-RestMethod -Uri "$origin/api/admin-session" -Method Post -ContentType 'application/json' -MaximumRedirection 0 -Body (@{password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}|ConvertTo-Json -Compress) -TimeoutSec 30
  if(!$login.token){throw 'Administrator login unsuccessful.'}
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$ptr=[IntPtr]::Zero
  $env:LIGERA_MIGRATION_TOKEN=$login.token
  & $node $script $root $mode
  if($LASTEXITCODE -ne 0){throw 'Some items failed; old Blob originals are retained.'}
  Write-Host 'Migration operation complete. Source Blob data retained.' -ForegroundColor Green
  exit 0
}catch{Write-Host ('ERROR: '+$_.Exception.Message) -ForegroundColor Red;exit 1}
finally{Remove-Item Env:LIGERA_MIGRATION_TOKEN -ErrorAction SilentlyContinue;if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}}
