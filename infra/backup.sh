#!/usr/bin/env bash
# Preview backup: database dump + uploads archive with checksums and retention.
# Install via cron on the ECS host, e.g.:
#   15 4 * * * ~/ieh-preview/infra/backup.sh >> ~/ieh-backups/backup.log 2>&1
set -euo pipefail
umask 077
cd "$(dirname "$0")"

COMPOSE="docker compose -p ieh-preview -f compose.preview.yml"
BACKUP_DIR="${BACKUP_DIR:-$HOME/ieh-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
TMP="$BACKUP_DIR/.incomplete-$STAMP"
mkdir -p "$BACKUP_DIR" "$TMP"
trap 'rm -rf "$TMP"' EXIT

$COMPOSE exec -T db pg_dump -U ieh -d ieh --format=custom > "$TMP/db-$STAMP.dump"
$COMPOSE exec -T api tar -czf - -C /app/data uploads > "$TMP/uploads-$STAMP.tar.gz"

( cd "$TMP" && sha256sum "db-$STAMP.dump" "uploads-$STAMP.tar.gz" > "checksums-$STAMP.txt" )

# Publish only after every artifact and checksum exists.
mv "$TMP/db-$STAMP.dump" "$TMP/uploads-$STAMP.tar.gz" "$TMP/checksums-$STAMP.txt" "$BACKUP_DIR/"
trap - EXIT
rmdir "$TMP"

find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
echo "backup complete: $BACKUP_DIR ($STAMP)"
