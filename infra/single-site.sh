#!/bin/sh
echo "Krikbuzz v0.18.1 combined startup: web + API + feed"
set -eu
# Production launcher for a single Docker instance. Never run several local Redis copies as a cluster.
export KB_SINGLE_SITE=true KB_ROLE=combined CRICKET_DATA_MODE="${CRICKET_DATA_MODE:-real}" NODE_ENV=production
export PORT="${PORT:-10000}"
export SUPABASE_URL="${SUPABASE_URL:-${NEXT_PUBLIC_SUPABASE_URL:-}}"
export SUPABASE_PUBLISHABLE_KEY="${SUPABASE_PUBLISHABLE_KEY:-${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}}"
export WEB_ORIGINS="${RENDER_EXTERNAL_URL:-${WEB_ORIGINS:-}}"
export WEB_ORIGINS="${WEB_ORIGINS%/}"
if [ -n "${ADDITIONAL_WEB_ORIGINS:-}" ]; then export WEB_ORIGINS="$WEB_ORIGINS,$ADDITIONAL_WEB_ORIGINS"; fi
cd /app/apps/api
if [ ! -f ../web/.next/BUILD_ID ]; then echo "Missing production website build" >&2; exit 1; fi
if [ -z "${REDIS_URL:-}" ]; then
 export REDIS_URL=redis://127.0.0.1:6379
 redis-server --bind 127.0.0.1 --protected-mode yes --port 6379 --save "" --appendonly no --maxmemory 32mb --maxmemory-policy noeviction --daemonize yes --pidfile /tmp/krikbuzz-redis.pid
 attempts=0
 until redis-cli -h 127.0.0.1 ping 2>/dev/null | grep -q PONG; do
  attempts=$((attempts+1))
  if [ "$attempts" -ge 50 ]; then echo "Local Redis failed to start" >&2; exit 1; fi
  sleep 0.1
 done
fi
node -e 'require("./dist/runtime").checkConfig(process.env)'
../../node_modules/.bin/prisma migrate deploy
exec node dist/main.js
