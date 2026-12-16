#!/usr/bin/env bash
# Local Postgres for the UI tests: (re)creates database "e2e" and loads the auth
# stub, all migrations, the seed and the pre-006 fixture. Never touches Supabase.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
DIR=${PMTOOL_E2E_DIR:-/tmp/pmtool-e2e}
PORT=${PMTOOL_E2E_PORT:-54330}
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)}
[ -n "${PGBIN:-}" ] || PGBIN=$(dirname "$(command -v pg_ctl)")
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
mkdir -p "$DIR/sock"
[ "$(id -u)" = 0 ] && chown postgres "$DIR" "$DIR/sock"
[ -d "$DIR/db" ] || as_pg "'$PGBIN/initdb' -D '$DIR/db' -A trust -U postgres" >/dev/null
as_pg "'$PGBIN/pg_ctl' -D '$DIR/db' status" >/dev/null 2>&1 ||
  as_pg "'$PGBIN/pg_ctl' -D '$DIR/db' -o '-p $PORT -k $DIR/sock' -l '$DIR/db.log' start -w" >/dev/null
PSQL=("$PGBIN/psql" -h "$DIR/sock" -p "$PORT" -U postgres -q -X)
"${PSQL[@]}" -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists e2e with (force)" -c "create database e2e"
PSQL+=(-d e2e -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f "$REPO/supabase/tests/00_auth_stub.sql"
for f in "$REPO"/supabase/migrations/00[1-5]_*.sql; do "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f "$REPO/supabase/seed.sql"
"${PSQL[@]}" -f "$REPO/supabase/tests/05_fixture_pre006.sql"
for f in "$REPO"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in 00[1-5]_*) ;; *) "${PSQL[@]}" -f "$f" ;; esac
done
"${PSQL[@]}" -c "insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000004', 'nina@example.com')"
echo "test database ready"
