#!/bin/sh
set -eu
: "${DATABASE_URL:?DATABASE_URL required}"
: "${DIRECT_URL:?DIRECT_URL required}"
cd /app/apps/api
exec ../../node_modules/.bin/prisma migrate deploy
