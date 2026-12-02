#!/usr/bin/env bash
# Capture desktop and mobile views of the running app into CAPTURE_DIR.
set -euo pipefail
cd "$(dirname "$0")"
: "${CAPTURE_URL:?Set CAPTURE_URL to the preview URL.}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR to the capture output directory.}"

set +e
/usr/bin/time -p node scripts/capture.mjs
status=$?
set -e
exit "$status"
