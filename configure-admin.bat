@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0infra\configure-admin.ps1"
if errorlevel 1 echo Admin configuration did not complete. Review the message above.
pause
