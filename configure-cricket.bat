@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0infra\configure-cricket.ps1"
if errorlevel 1 echo Configuration failed. Review the message above.
pause
