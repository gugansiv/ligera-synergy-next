$ErrorActionPreference = 'Stop'
$env:HOST = '0.0.0.0'
$env:PORT = '8787'
if (-not $env:LIGERA_LAN_ADMIN_KEY) {
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  $env:LIGERA_LAN_ADMIN_KEY = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}
Write-Host ''
Write-Host 'Ligera Synergy LAN Signage' -ForegroundColor Cyan
Write-Host 'Admin key (save this securely):' -ForegroundColor Yellow
Write-Host $env:LIGERA_LAN_ADMIN_KEY -ForegroundColor Green
Write-Host ''
node (Join-Path $PSScriptRoot 'server.mjs')
