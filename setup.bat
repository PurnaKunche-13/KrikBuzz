@echo off
setlocal
cd /d "%~dp0"
where docker >nul 2>&1
if errorlevel 1 (
 echo Install Docker Desktop for Windows and start its Linux container engine.
 goto fail
)
docker info >nul 2>&1
if errorlevel 1 (
 echo Docker is not running. Start Docker Desktop and wait for it to be ready.
 goto fail
)
docker compose version >nul 2>&1
if errorlevel 1 goto fail
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0infra\init-env.ps1"
if errorlevel 1 goto fail
echo Setup template created. Configure DATABASE_URL and optional AI and Google OAuth credentials; see README.md.
echo Edit .env then run run-app.bat.
notepad .env
exit /b 0
:fail
echo Setup failed. Review the message above.
pause
exit /b 1
