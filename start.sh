#!/usr/bin/env bash
# Build and serve the static game in the foreground for the controller.
set -euo pipefail
cd "$(dirname "$0")"

PROJECT_DIR="$(pwd)"
PORT="${PORT:-3000}"
if [[ ! "$PORT" =~ ^[1-9][0-9]*$ ]]; then
  echo "PORT must be a positive integer (got: $PORT)" >&2
  exit 1
fi
export PORT

OPENCODE_WEB_DIR="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
DEPLOY_OUT="$OPENCODE_WEB_DIR/deployment-output.json"
mkdir -p "$OPENCODE_WEB_DIR"

timed() {
  local label="$1"
  shift
  printf '[timing] %s\n' "$label"
  /usr/bin/time -p "$@"
}

# Install dependencies only when the manifest/lockfile set changed.
if [[ -f package-lock.json ]]; then
  deps_hash="$(sha256sum package.json package-lock.json | sha256sum | cut -d' ' -f1)"
else
  deps_hash="$(sha256sum package.json | sha256sum | cut -d' ' -f1)"
fi
deps_stamp="$OPENCODE_WEB_DIR/project-dependencies.sha256"
installed_hash=""
[[ ! -f "$deps_stamp" ]] || installed_hash="$(cat "$deps_stamp")"
if [[ ! -x node_modules/.bin/vite || "$installed_hash" != "$deps_hash" ]]; then
  if [[ -f package-lock.json ]]; then
    timed 'install dependencies (npm ci)' npm ci --no-audit --no-fund
  else
    timed 'install dependencies (npm install)' npm install --no-audit --no-fund
  fi
  printf '%s' "$deps_hash" > "$deps_stamp"
fi

# Build only when dist is missing, incomplete, or older than the shipped source.
needs_build=false
if [[ ! -f dist/index.html ]]; then
  needs_build=true
elif ! grep -qE '(src|href)="[^"]+\.(js|css)"' dist/index.html; then
  needs_build=true
elif [[ -n "$(find src public index.html package.json package-lock.json -newer dist/index.html -print -quit 2>/dev/null)" ]]; then
  needs_build=true
fi
if [[ "$needs_build" == true ]]; then
  timed 'build static output' npm run build
fi

# Publish the absolute static directory only after index.html exists.
timed 'write deployment-output.json' node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const built = path.resolve(process.argv[1]);
  const project = path.resolve(process.argv[3]);
  if (!fs.existsSync(path.join(built, "index.html"))) {
    console.error(`Missing ${path.join(built, "index.html")}`);
    process.exit(1);
  }
  if (built !== project && !built.startsWith(project + path.sep)) {
    console.error(`Built directory is outside the project: ${built}`);
    process.exit(1);
  }
  fs.writeFileSync(process.argv[2], JSON.stringify({ project, directory: built }));
' dist "$DEPLOY_OUT" "$PROJECT_DIR"

# Foreground static server; the controller owns the tmux session and port lifecycle.
timed 'serve dist' node scripts/serve.mjs
