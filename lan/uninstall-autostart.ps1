$ErrorActionPreference = 'Stop'
$TaskName = 'Ligera Synergy LAN Server'
if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Host 'Automatic startup removed. Your local media and settings were not deleted.' -ForegroundColor Green
} else {
  Write-Host 'The Ligera Synergy startup task is not installed.'
}
