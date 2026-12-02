#!/usr/bin/env bash
# Once-per-worker prerequisites.
set -euo pipefail

# The shared Playwright runtime expects chromium-1243 while the image ships
# chromium-1255. Align the revision so capture can launch a browser.
playwright_cache="${HOME}/.cache/ms-playwright"
if [[ -d "$playwright_cache/chromium-1255" && ! -e "$playwright_cache/chromium-1243" ]]; then
  /usr/bin/time -p ln -s "$playwright_cache/chromium-1255" "$playwright_cache/chromium-1243"
fi
