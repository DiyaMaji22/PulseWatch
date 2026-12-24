#!/usr/bin/env bash
set -euo pipefail

: "${MONGODB_URI:?Set MONGODB_URI before running a backup}"
[[ "$MONGODB_URI" != *$'\n'* && "$MONGODB_URI" != *$'\r'* ]] || { echo 'MONGODB_URI must not contain line breaks' >&2; exit 2; }
BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/pulsewatch-$STAMP.archive.gz"

command -v mongodump >/dev/null 2>&1 || { echo 'mongodump is required (MongoDB Database Tools).' >&2; exit 127; }

# Keep the credential-bearing URI out of mongodump's process arguments.
CONFIG_FILE="$(mktemp "${TMPDIR:-/tmp}/pulsewatch-mongodump.XXXXXX")"
chmod 600 "$CONFIG_FILE"
URI_YAML="${MONGODB_URI//\\/\\\\}"
URI_YAML="${URI_YAML//\"/\\\"}"
printf 'uri: "%s"\n' "$URI_YAML" > "$CONFIG_FILE"
SUCCESS=0
cleanup() {
  rm -f "$CONFIG_FILE"
  if [[ "$SUCCESS" != '1' ]]; then rm -f "$OUT"; fi
}
trap cleanup EXIT

mongodump --config "$CONFIG_FILE" --archive="$OUT" --gzip
chmod 600 "$OUT"
SUCCESS=1
echo "Backup created: $OUT"
