#!/bin/sh
echo "Krikbuzz v0.20.0 combined startup: web + API + feed"
set -eu
# Production launcher for a single Docker instance. Never run several local Redis copies as a cluster.
export KB_SINGLE_SITE=true KB_ROLE=combined CRICKET_DATA_MODE=demo NODE_ENV=production
export PORT="${PORT:-10000}"
export SUPABASE_URL="${SUPABASE_URL:-${NEXT_PUBLIC_SUPABASE_URL:-}}"
export SUPABASE_PUBLISHABLE_KEY="${SUPABASE_PUBLISHABLE_KEY:-${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}}"
export WEB_ORIGINS="${RENDER_EXTERNAL_URL:-${WEB_ORIGINS:-}}"
export WEB_ORIGINS="${WEB_ORIGINS%/}"
if [ -n "${ADDITIONAL_WEB_ORIGINS:-}" ]; then export WEB_ORIGINS="$WEB_ORIGINS,$ADDITIONAL_WEB_ORIGINS"; fi
# Fail before starting Redis or migrating if the existing service lacks its signing key.
if [ -z "${AUTH_JWT_SECRET:-}" ] || [ "${#AUTH_JWT_SECRET}" -lt 32 ]; then
 echo "Configure a stable AUTH_JWT_SECRET (32+ characters) in Render Environment; see RENDER-RECOVERY.md" >&2
 exit 1
fi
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
node -e 'const Redis=require("ioredis"); const r=new Redis(process.env.REDIS_URL,{connectTimeout:5000,commandTimeout:5000,maxRetriesPerRequest:0,retryStrategy:()=>null}); r.on("error",()=>{}); r.ping().then(v=>{if(v!=="PONG")throw Error("Redis ping failed");}).catch(()=>{console.error("Redis startup check failed");process.exitCode=1;}).finally(()=>r.disconnect())'
if [ "${KB_RUN_MIGRATIONS:-false}" = true ]; then
 sh /app/infra/migrate.sh
fi
exec node dist/main.js
