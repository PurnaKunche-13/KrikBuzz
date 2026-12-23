#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
test -f .env || { echo 'Run ./setup.sh first'; exit 1; }
docker compose up -d --build --wait --wait-timeout 240
echo 'Open http://localhost:3000'
