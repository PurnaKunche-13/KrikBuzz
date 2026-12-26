@echo off
cd /d "%~dp0"
if not exist .env powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0infra\init-env.ps1"
docker compose -f compose.evaluation.yaml up -d --build --wait
if errorlevel 1 (
  docker compose -f compose.evaluation.yaml logs --tail=80
  pause
  exit /b 1
)
start "" "http://localhost:8080"
