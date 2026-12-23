$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (!(Test-Path .env)) { throw 'Run setup.bat first to initialize the private .env file.' }
$secret = Read-Host 'Paste your Sportmonks API token (hidden)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
    $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim()
    if ($token -notmatch '^[A-Za-z0-9._~-]+$') { throw 'Token is empty or contains unsupported characters. Copy the API token exactly from Sportmonks.' }
    $lines = @(Get-Content .env | Where-Object { $_ -notmatch '^\s*(CRICKET_DATA_MODE|SPORTMONKS_API_TOKEN)\s*=' })
    $lines += 'CRICKET_DATA_MODE=real'
    $lines += "SPORTMONKS_API_TOKEN=$token"
    $lines | Set-Content -Encoding ASCII .env
    Write-Host 'Saved the cricket API token privately. Run run-app.bat to start the real feed.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Variable token -ErrorAction SilentlyContinue
}
