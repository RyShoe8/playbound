#!/usr/bin/env bash
# Network-only Chromium helper. Run as root; runtime runs as playbound.
set -euo pipefail
SOURCE="$(cd "$(dirname "$0")" && pwd)/moddb-resolver"
TARGET=/opt/playbound-host/tools/moddb-resolver
test "$(id -u)" = 0
command -v xvfb-run >/dev/null
mkdir -p "$TARGET"
cp "$SOURCE/package.json" "$SOURCE/package-lock.json" "$TARGET/"
npm ci --prefix "$TARGET" --no-audit --no-fund
chown root:root "$TARGET/node_modules/electron/dist/chrome-sandbox"
chmod 4755 "$TARGET/node_modules/electron/dist/chrome-sandbox"
