$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (Test-Path .env) { Write-Host '.env already exists; preserving credentials. Add the new Supabase variables if upgrading.'; exit 0 }
Copy-Item .env.example .env
Write-Host 'Created .env. Fill in Supabase database URI, project URL, publishable key, admin Google email and Sportmonks token before running.'
