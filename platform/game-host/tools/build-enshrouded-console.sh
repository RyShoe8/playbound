#!/usr/bin/env bash
# Build inside the disposable Linux agent checkout. Never download an
# executable wrapper from a mirror or write into a customer world.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 022
tmp=$(mktemp ./.enshrouded-console.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
compiler=x86_64-w64-mingw32-gcc
if ! command -v "$compiler" >/dev/null; then compiler=x86_64-w64-mingw32-gcc-posix; fi
"$compiler" -Wall -Werror -O2 -Wl,--no-insert-timestamp -o "$tmp" tools/enshrouded-console.c
chmod 0555 "$tmp"
mv -T -- "$tmp" enshrouded-console.exe
