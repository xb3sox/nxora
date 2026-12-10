#!/bin/sh
# NEXORA container entrypoint (D63).
#
# The database lives on the data volume, never in the image. On an EMPTY volume
# the database is created once from the template baked in at image build
# (prisma/provision.ts; which rows it holds is the NEXORA_FIRST_BOOT_DATA build
# argument). After that this script never creates a database again: a volume
# that was initialised once but has lost its database file is a data-loss
# signal, and the container refuses to start instead of hiding it behind a
# fresh database.
set -eu
umask 077

db_file="${DATABASE_URL#file:}"
template="${NEXORA_DB_TEMPLATE:-/app/db-template/custom.db}"
capture_dir="${NEXORA_CAPTURE_DIR:-/data/captures}"
db_dir="$(dirname "$db_file")"
marker="$db_dir/.nexora-initialized"

case "$db_file" in
  /*) ;;
  *) echo "[entrypoint] DATABASE_URL must be file:/absolute/path on the data volume (got: ${DATABASE_URL})" >&2; exit 1 ;;
esac

if [ -s "$db_file" ]; then
  echo "[entrypoint] existing database kept: $db_file"
elif [ -e "$marker" ]; then
  echo "[entrypoint] REFUSING TO START: $db_file is missing or empty, but this volume was initialised before ($marker)." >&2
  echo "[entrypoint] Restore a backup to $db_file (docs/RUNBOOK.md). Only if a new empty database is really intended: delete $marker." >&2
  exit 1
else
  mkdir -p "$db_dir"
  cp "$template" "$db_file.tmp.$$"
  mv "$db_file.tmp.$$" "$db_file"
  echo "[entrypoint] empty volume: database created from the image template at $db_file"
fi
[ -e "$marker" ] || date -u +%Y-%m-%dT%H:%M:%SZ > "$marker"

mkdir -p "$capture_dir"

exec "$@"
