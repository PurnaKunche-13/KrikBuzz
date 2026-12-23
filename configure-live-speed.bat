@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0infra\configure-live-speed.ps1"
if errorlevel 1 echo Settings could not be applied. Check the message above.
pause
