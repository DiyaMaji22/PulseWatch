#!/usr/bin/env bash
set -euo pipefail

: "${MONGODB_URI:?Set MONGODB_URI before restoring}"
[[ "$MONGODB_URI" != *$'\n'* && "$MONGODB_URI" != *$'\r'* ]] || { echo 'MONGODB_URI must not contain line breaks' >&2; exit 2; }
ARCHIVE="${1:-}"
: "${ARCHIVE:?Usage: bash ops/restore-mongodb.sh <backup.archive.gz>}"
[[ -f "$ARCHIVE" ]] || { echo "Backup archive not found: $ARCHIVE" >&2; exit 2; }
[[ "${CONFIRM_RESTORE:-}" == 'YES' ]] || { echo 'Set CONFIRM_RESTORE=YES to acknowledge that data will be imported.' >&2; exit 2; }
command -v mongorestore >/dev/null 2>&1 || { echo 'mongorestore is required (MongoDB Database Tools).' >&2; exit 127; }

# Use the Database Tools config-file channel for the sensitive connection URI.
CONFIG_FILE="$(mktemp "${TMPDIR:-/tmp}/pulsewatch-mongorestore.XXXXXX")"
chmod 600 "$CONFIG_FILE"
URI_YAML="${MONGODB_URI//\\/\\\\}"
URI_YAML="${URI_YAML//\"/\\\"}"
printf 'uri: "%s"\n' "$URI_YAML" > "$CONFIG_FILE"
trap 'rm -f "$CONFIG_FILE"' EXIT

ARGS=(--config "$CONFIG_FILE" --archive="$ARCHIVE" --gzip)
if [[ "${RESTORE_DROP:-NO}" == 'YES' ]]; then
  ARGS+=(--drop)
fi
mongorestore "${ARGS[@]}"
echo 'Restore completed.'
