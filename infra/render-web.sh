#!/bin/sh
set -eu
: "${API_HOST:?Missing public Render API hostname}"
: "${NEXT_PUBLIC_SUPABASE_URL:?Missing Supabase URL}"
: "${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:?Missing Supabase publishable key}"
case "$API_HOST" in *[!a-zA-Z0-9.-]*) echo "Expected only the API hostname"; exit 1;; esac
case "$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" in sb_publishable_*) ;; *) echo "Use a Supabase sb_publishable_ key"; exit 1;; esac
export NEXT_PUBLIC_API_URL="https://$API_HOST"
export NEXT_TELEMETRY_DISABLED=1
npm run build -w @krikbuzz/web
