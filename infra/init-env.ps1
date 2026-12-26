$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (Test-Path .env) { Write-Host '.env already exists; preserving credentials. Add missing variables from .env.example.'; exit 0 }
Copy-Item .env.example .env
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$secret = ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
(Get-Content .env) -replace '^AUTH_JWT_SECRET=$', "AUTH_JWT_SECRET=$secret" | Set-Content .env -Encoding ASCII
Write-Host 'Created .env and a random email authentication secret. Fill DATABASE_URL, and AI credentials for moderated chat. Google and Sportmonks are optional.'
