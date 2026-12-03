#!/usr/bin/env bash
# Capture desktop and mobile views of the running app into CAPTURE_DIR.
set -euo pipefail
cd "$(dirname "$0")"

: "${CAPTURE_URL:?Set CAPTURE_URL to the preview URL.}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR to the capture output directory.}"

timed() {
  local label="$1"
  shift
  printf '[timing] %s\n' "$label" >&2
  /usr/bin/time -p "$@"
}

started_at=$SECONDS

timed 'prepare capture directory' mkdir -p "$CAPTURE_DIR"

status=0
timed 'run playwright capture' node scripts/capture.mjs || status=$?

printf '[timing] capture.sh total: %ss\n' "$((SECONDS - started_at))" >&2
exit "$status"
