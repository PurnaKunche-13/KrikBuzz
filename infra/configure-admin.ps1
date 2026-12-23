$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (!(Test-Path .env)) { throw 'Run setup.bat first.' }
Write-Host 'Only grant access to an account you own or explicitly trust.'
$email = (Read-Host 'Enter the exact Google email shown on the Admin access page').Trim().ToLowerInvariant()
if ($email -notmatch '^[A-Za-z0-9.!#$%&*+/=?^_~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$') { throw 'Enter one valid email; no spaces or commas.' }
$subject = (Read-Host 'Optional: exact Supabase Authentication user UUID (leave blank for normal verified Google email)').Trim().ToLowerInvariant()
if ($subject -and $subject -notmatch '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') { throw 'Invalid UUID.' }
if ($subject) { Write-Host 'Only enter the UUID independently verified in YOUR Supabase dashboard, not an ID from another person.' }
if ((Read-Host "Add $email to the server administrator allowlist? Type YES") -cne 'YES') { Write-Host 'Cancelled.'; exit 0 }
$lines = @(Get-Content .env)
function Add-AllowlistEntry($key, $value) {
    $existing = @()
    foreach ($line in $script:lines) {
        if ($line -match ('^\s*' + $key + '\s*=\s*(.*)$')) {
            $raw = ($Matches[1] -split '\s+#',2)[0].Trim().Trim('"').Trim("'")
            $existing += @($raw -split ',' | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ })
        }
    }
    $script:lines = @($script:lines | Where-Object { $_ -notmatch ('^\s*' + $key + '\s*=') })
    $all = @($existing + $value | Where-Object { $_ } | Select-Object -Unique)
    $script:lines += ($key + '=' + ($all -join ','))
}
Add-AllowlistEntry 'ADMIN_EMAILS' $email
if ($subject) { Add-AllowlistEntry 'ADMIN_USER_IDS' $subject }
# Preserve UTF-8 without BOM and do not print secrets.
[System.IO.File]::WriteAllLines((Join-Path (Get-Location).Path '.env'), [string[]]$lines, (New-Object System.Text.UTF8Encoding($false)))
Remove-Item Env:ADMIN_EMAILS -ErrorAction SilentlyContinue
Remove-Item Env:ADMIN_USER_IDS -ErrorAction SilentlyContinue
Write-Host 'Saved administrator allowlist. Recreating API container...'
docker compose up -d --build --force-recreate --wait --wait-timeout 240 api
if ($LASTEXITCODE -ne 0) { throw 'Allowlist saved, but API restart failed. Run run-app.bat and review the logs.' }
Write-Host 'Now open http://localhost:3000/admin and select Retry access or sign in again.'
