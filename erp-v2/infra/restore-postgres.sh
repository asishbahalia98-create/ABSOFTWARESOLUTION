#!/usr/bin/env sh
set -eu

if [ "$#" -ne 1 ]; then
  echo "Usage: RESTORE_DATABASE_URL='postgres://...' $0 /path/to/ab-erp-backup.dump" >&2
  exit 2
fi
: "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL to a separate, empty recovery database}"
backup="$1"
[ -f "$backup" ] || { echo "Backup file not found: $backup" >&2; exit 1; }
command -v pg_restore >/dev/null 2>&1 || { echo "pg_restore is required" >&2; exit 1; }
command -v psql >/dev/null 2>&1 || { echo "psql is required" >&2; exit 1; }

checksum="$backup.sha256"
if [ -f "$checksum" ]; then
  (cd "$(dirname "$backup")" && sha256sum -c "$(basename "$checksum")")
else
  echo "Warning: no checksum file found; proceeding only after archive validation." >&2
fi

# Never drop objects or overwrite an existing database. Restore only into an empty target.
table_count="$(psql "$RESTORE_DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema');")"
[ "$table_count" = "0" ] || {
  echo "Refusing restore: target database contains $table_count user tables. Use a new empty recovery database." >&2
  exit 1
}
pg_restore --list "$backup" >/dev/null
pg_restore --exit-on-error --no-owner --no-acl --dbname "$RESTORE_DATABASE_URL" "$backup"
echo "Restore completed into the empty target database. Validate application data before switching traffic."
