#!/usr/bin/env bash
# Restore the newest backup into a scratch database and compare key counts.
# Weekly cron: 0 5 * * 0 ~/ieh-preview/infra/restore-check.sh >> ~/ieh-backups/restore.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"

BACKUP_DIR="${BACKUP_DIR:-$HOME/ieh-backups}"
LATEST="$(ls -t "$BACKUP_DIR"/db-*.dump | head -1)"
SCRATCH="ieh_restore_check"
PSQL="docker exec ieh-preview-db-1 psql -U ieh -d"

$PSQL postgres -c "DROP DATABASE IF EXISTS $SCRATCH" >/dev/null
$PSQL postgres -c "CREATE DATABASE $SCRATCH" >/dev/null
cat "$LATEST" | docker exec -i ieh-preview-db-1 pg_restore -U ieh -d "$SCRATCH" --no-owner

QUERY="SELECT (SELECT count(*) FROM accounts) || '|' ||
              (SELECT count(*) FROM memberships) || '|' ||
              (SELECT count(*) FROM schema_migrations)"
LIVE="$($PSQL ieh -tAc "$QUERY")"
RESTORED="$($PSQL "$SCRATCH" -tAc "$QUERY")"
$PSQL postgres -c "DROP DATABASE $SCRATCH" >/dev/null

if [ "$LIVE" != "$RESTORED" ]; then
  echo "RESTORE CHECK FAILED live=$LIVE restored=$RESTORED ($LATEST)"
  exit 1
fi
echo "restore check ok: $LIVE ($LATEST)"
