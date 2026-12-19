$ErrorActionPreference = 'Stop'
$env:HOST = '0.0.0.0'
$env:PORT = '8787'
if (-not $env:LIGERA_LAN_ADMIN_KEY) {
  $env:LIGERA_LAN_ADMIN_KEY = [System.Guid]::NewGuid().ToString('N') + [System.Guid]::NewGuid().ToString('N')
}
Write-Host ''
Write-Host 'Ligera Synergy LAN Signage' -ForegroundColor Cyan
Write-Host 'Admin key (save this securely):' -ForegroundColor Yellow
Write-Host $env:LIGERA_LAN_ADMIN_KEY -ForegroundColor Green
Write-Host ''
node (Join-Path $PSScriptRoot 'server.mjs')
