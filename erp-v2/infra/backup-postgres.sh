#!/usr/bin/env sh
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-0}" # 0 means keep indefinitely; monitor storage capacity.
mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$BACKUP_DIR/ab-erp-$stamp.dump"
pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" > "$file"
sha256sum "$file" > "$file.sha256"
if [ "$RETENTION_DAYS" -gt 0 ]; then
  find "$BACKUP_DIR" -type f -name 'ab-erp-*.dump' -mtime "+$RETENTION_DAYS" -delete
  find "$BACKUP_DIR" -type f -name 'ab-erp-*.dump.sha256' -mtime "+$RETENTION_DAYS" -delete
fi
echo "Backup created: $file"
echo "Copy this backup and checksum to a separate off-device location."
