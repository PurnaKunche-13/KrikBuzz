#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
docker info >/dev/null
if [ ! -f .env ]; then
  umask 077
  cp .env.example .env
fi
echo 'Configure .env and Google OAuth as described in docs/SUPABASE-GOOGLE.md, then run ./run-app.sh'
