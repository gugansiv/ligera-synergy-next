$ErrorActionPreference = 'Stop'
$env:HOST = '0.0.0.0'
$env:PORT = '8787'
$DataDir = Join-Path $PSScriptRoot 'data'
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
$KeyFile = Join-Path $DataDir 'admin-key.txt'
if (-not (Test-Path $KeyFile)) {
  $Bytes = New-Object byte[] 32
  $Rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $Rng.GetBytes($Bytes)
  $Rng.Dispose()
  $Key = [BitConverter]::ToString($Bytes).Replace('-', '').ToLowerInvariant()
  Set-Content -Path $KeyFile -Value $Key -NoNewline -Encoding ascii
}
Write-Host ''
Write-Host 'Ligera Synergy LAN Signage' -ForegroundColor Cyan
Write-Host 'Persistent admin key:' -ForegroundColor Yellow
Get-Content $KeyFile
Write-Host ''
node (Join-Path $PSScriptRoot 'server.mjs')
