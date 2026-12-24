#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_VERIFY="${BACKUP_VERIFY:-true}"

: "${MONGODB_URI:?Set MONGODB_URI before starting scheduled backups}"
[[ "$BACKUP_INTERVAL_SECONDS" =~ ^[0-9]+$ ]] && (( BACKUP_INTERVAL_SECONDS >= 300 )) || { echo 'BACKUP_INTERVAL_SECONDS must be an integer of at least 300' >&2; exit 2; }
[[ "$BACKUP_RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( BACKUP_RETENTION_DAYS >= 1 && BACKUP_RETENTION_DAYS <= 365 )) || { echo 'BACKUP_RETENTION_DAYS must be between 1 and 365' >&2; exit 2; }
[[ "$BACKUP_VERIFY" == 'true' || "$BACKUP_VERIFY" == 'false' ]] || { echo 'BACKUP_VERIFY must be true or false' >&2; exit 2; }

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
echo "PulseWatch backup scheduler active; interval=${BACKUP_INTERVAL_SECONDS}s retention=${BACKUP_RETENTION_DAYS}d verification=${BACKUP_VERIFY}"

while true; do
  started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if output="$(BACKUP_DIR="$BACKUP_DIR" bash "$SCRIPT_DIR/backup-mongodb.sh" 2>&1)"; then
    printf '%s\n' "$output"
    archive="$(printf '%s\n' "$output" | sed -n 's/^Backup created: //p' | tail -n 1)"
    if [[ -z "$archive" ]]; then
      echo 'Backup command completed but did not report an archive path; skipping verification.' >&2
    elif [[ "$BACKUP_VERIFY" == 'true' ]]; then
      if BACKUP_ARCHIVE="$archive" node "$SCRIPT_DIR/../server/scripts/verify-backup.mjs"; then
        echo "Backup and isolated restore verification succeeded at $started_at"
      else
        echo "Backup was created but restore verification failed; archive retained: $archive" >&2
      fi
    fi
    find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pulsewatch-*.archive.gz' -mtime "+$BACKUP_RETENTION_DAYS" -delete
  else
    printf 'Scheduled backup failed at %s:\n%s\n' "$started_at" "$output" >&2
  fi
  sleep "$BACKUP_INTERVAL_SECONDS"
done
