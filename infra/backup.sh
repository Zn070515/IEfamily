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
mkdir -p "$BACKUP_DIR"

$COMPOSE exec -T db pg_dump -U ieh -d ieh --format=custom > "$BACKUP_DIR/db-$STAMP.dump"
$COMPOSE exec -T api tar -czf - -C /app/data uploads > "$BACKUP_DIR/uploads-$STAMP.tar.gz"

( cd "$BACKUP_DIR" && sha256sum "db-$STAMP.dump" "uploads-$STAMP.tar.gz" > "checksums-$STAMP.txt" )

find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
echo "backup complete: $BACKUP_DIR ($STAMP)"
