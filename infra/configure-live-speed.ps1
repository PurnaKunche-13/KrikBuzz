$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (!(Test-Path .env)) { throw 'Copy your existing .env or run setup.bat first.' }
Write-Host 'Only use the quota allocated to this app. Check provider limits first.'
[int]$budget = Read-Host 'Allowed API calls per hour for this app'
[int]$minimum = Read-Host 'Shortest permitted interval between score polls, in milliseconds'
if ($budget -lt 100 -or $budget -gt 1000000 -or $minimum -lt 1 -or $minimum -gt 3600000) {throw 'Enter valid positive whole numbers (100 to 1000000 hourly calls).'}
$interval = [Math]::Max(250.0,[Math]::Max([double]$minimum,[Math]::Ceiling(3600000.0/($budget*0.85))))
$usage = [Math]::Ceiling(3600000.0/$interval)
Write-Host "Score polling every $interval ms, up to $usage scheduled requests per hour. Remaining calls are available to details and fixtures."
Write-Host 'Provider publication time, network and rendering are additional. This will not change your provider plan.'
if ((Read-Host 'Type YES to update only these two settings') -cne 'YES') {Write-Host 'No changes made.';exit 0}
$lines = @([System.IO.File]::ReadAllLines((Resolve-Path .env).Path) | Where-Object {$_ -notmatch '^\s*(SPORTMONKS_POLL_MS|SPORTMONKS_MAX_CALLS_PER_HOUR)\s*='})
$lines += "SPORTMONKS_POLL_MS=$interval"
$lines += "SPORTMONKS_MAX_CALLS_PER_HOUR=$budget"
[System.IO.File]::WriteAllLines((Resolve-Path .env).Path,[string[]]$lines,(New-Object System.Text.UTF8Encoding($false)))
Write-Host 'Saved. Run run-app.bat to apply and check http://localhost:4000/cricket-data/status'
