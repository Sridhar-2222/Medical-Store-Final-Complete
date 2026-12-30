#!/bin/sh
# Tests supabase-bharose-distributor-menu.sql on a throwaway local PostgreSQL. Touches no real database.
# Needs PostgreSQL 15+ installed (initdb, pg_ctl, psql). Run: sh tools/test-menu-sql.sh
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)
W=$(mktemp -d)
AS=""
if [ "$(id -u)" = 0 ]; then chown postgres "$W"; AS="runuser -u postgres --"; fi
trap '$AS "$BIN/pg_ctl" -D "$W/db" -m immediate stop >/dev/null 2>&1 || true' EXIT
$AS "$BIN/initdb" -D "$W/db" -A trust -U postgres >/dev/null
$AS "$BIN/pg_ctl" -D "$W/db" -o "-c listen_addresses='' -k $W" -l "$W/log" -w start >/dev/null
run() { psql -h "$W" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
run -f "$ROOT/test/sql/stub.sql"
for i in 1 2; do # twice: both files must be safe to run again
  run -f "$ROOT/supabase-bharose-distributor-stock.sql" 2>&1 | grep -v NOTICE || true
  run -f "$ROOT/supabase-bharose-distributor-menu.sql" 2>&1 | grep -v NOTICE || true
done
run -At -f "$ROOT/test/sql/distributor-menu.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //' | grep -v '^$' > "$W/out" || true
cat "$W/out"
if grep -q -E 'ERROR|FAILED' "$W/out"; then echo "NOT OK"; exit 1; fi
grep -q "suspended distributor's QR opens nothing" "$W/out" && echo "all $(grep -c '^ok' "$W/out") checks passed"
