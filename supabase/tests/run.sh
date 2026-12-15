#!/usr/bin/env bash
# Runs all migrations, the seed and every test_*.sql on a throwaway local
# Postgres (16 or 17), then removes it. Usage: supabase/tests/run.sh
# Nothing here touches the live Supabase project.
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO=$(pwd)
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)}
[ -n "${PGBIN:-}" ] || PGBIN=$(dirname "$(command -v pg_ctl)")
PORT=${PORT:-54329}
DIR=$(mktemp -d)
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$DIR"
cleanup() { as_pg "'$PGBIN/pg_ctl' -D '$DIR/data' stop -m fast" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
as_pg "'$PGBIN/initdb' -D '$DIR/data' -A trust -U postgres" >/dev/null
as_pg "'$PGBIN/pg_ctl' -D '$DIR/data' -o '-p $PORT -k $DIR' -l '$DIR/log' start -w" >/dev/null
PSQL=("$PGBIN/psql" -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
apply() { echo "  - $(basename "$1")"; "${PSQL[@]}" -f "$1" >/dev/null; }
echo "Applying to a throwaway Postgres ($("$PGBIN/postgres" --version)):"
apply "$REPO/supabase/tests/00_auth_stub.sql"
for f in "$REPO"/supabase/migrations/00[1-5]_*.sql; do apply "$f"; done
apply "$REPO/supabase/seed.sql"
apply "$REPO/supabase/tests/05_fixture_pre006.sql"
for f in "$REPO"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in 00[1-5]_*) ;; *) apply "$f" ;; esac
done
for t in "$REPO"/supabase/tests/test_*.sql; do
  echo "Running $(basename "$t")"
  "${PSQL[@]}" -t -f "$t" | sed '/^\s*$/d'
done
echo "All database tests passed."
