@echo off
cd /d "%~dp0"
docker compose down
echo Stopped. Your database and points remain saved in Docker volumes.
pause
