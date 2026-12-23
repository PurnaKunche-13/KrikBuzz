@echo off
setlocal
cd /d "%~dp0"
if not exist .env (
 echo Run setup.bat first.
 pause
 exit /b 1
)
docker info >nul 2>&1
if errorlevel 1 (
 echo Please start Docker Desktop.
 pause
 exit /b 1
)
rem Use the administrator configuration in this project .env.
set "ADMIN_EMAILS="
set "ADMIN_USER_IDS="
docker compose up -d --build --wait --wait-timeout 240
if errorlevel 1 (
 docker compose ps
 docker compose logs --tail=80 api web
 echo Startup failed. Check whether ports 3000 and 4000 are in use.
 pause
 exit /b 1
)
echo Krikbuzz Live is ready at http://localhost:3000
echo Admin dashboard: http://localhost:3000/admin
start "" "http://localhost:3000"
exit /b 0
