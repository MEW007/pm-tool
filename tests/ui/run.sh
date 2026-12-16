#!/usr/bin/env bash
# Runs the UI tests in Chromium against a local Postgres with all migrations,
# through a small PostgREST stand-in (shim.cjs). Each test file gets a fresh
# database. Usage: tests/ui/run.sh   (see tests/ui/README.md for the one-time setup)
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO=$(pwd)
DIR=${PMTOOL_E2E_DIR:-/tmp/pmtool-e2e}
PORT=${PMTOOL_E2E_PORT:-54330}
export PMTOOL_E2E_DIR=$DIR
SHIM_PORT=3999
APP_PORT=5199
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)}
[ -n "${PGBIN:-}" ] || PGBIN=$(dirname "$(command -v pg_ctl)")
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
SHIM_PID=""; VITE_PID=""
stop_shim() { [ -n "$SHIM_PID" ] && kill "$SHIM_PID" 2>/dev/null || true; SHIM_PID=""; }
cleanup() {
  stop_shim
  [ -n "$VITE_PID" ] && kill "$VITE_PID" 2>/dev/null || true
  as_pg "'$PGBIN/pg_ctl' -D '$DIR/db' stop -m fast" >/dev/null 2>&1 || true
}
trap cleanup EXIT
mkdir -p tests/ui/output
VITE_SUPABASE_URL=http://localhost:$SHIM_PORT VITE_SUPABASE_ANON_KEY=test \
  npx vite --port $APP_PORT --strictPort >tests/ui/output/vite.log 2>&1 &
VITE_PID=$!
status=0
for t in tests/ui/test-*.cjs; do
  stop_shim
  bash tests/ui/setup-db.sh >/dev/null
  PGHOST=$DIR/sock PGPORT=$PORT SHIM_PORT=$SHIM_PORT node tests/ui/shim.cjs >tests/ui/output/shim.log 2>&1 &
  SHIM_PID=$!
  for _ in $(seq 1 30); do
    curl -s -o /dev/null "http://localhost:$APP_PORT/pm-tool/" && curl -s -o /dev/null "http://localhost:$SHIM_PORT/__log" && break
    sleep 1
  done
  echo "== $(basename "$t")"
  node "$t" || status=1
done
exit $status
