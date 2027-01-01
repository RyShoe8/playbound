#!/usr/bin/env bash
# Internal staging only. Never package game files or install libraries globally.
# Usage: bash package-source-runtime.sh STAGED_GAMES NEW_OUTPUT_DIRECTORY
set -euo pipefail
umask 077
export LC_ALL=C
unset TAR_OPTIONS GZIP
[[ $# == 2 && $EUID -ne 0 ]] || exit 2
games=$(realpath -e -- "$1")
# Pin the complete tree including SONAME links from the two tested depots.
expected=ae0ca5a5e47a823de08913fd0414526c57802f560b752b0ea081d1cd2f97809a
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
for game in dystopia zombie-panic-source; do
  cd "$games/$game"
  [[ -d runtime && ! -L runtime ]]
  tar --sort=name --format=ustar --mtime=@0 --mode=u=rwX,go=rX \
    --numeric-owner --owner=0 --group=0 -cf "$work/runtime.tar" runtime
  printf '%s  %s\n' "$expected" "$work/runtime.tar" | sha256sum -c - --status || {
    echo "Unexpected $game runtime. Review dependencies and repeat staging before repinning." >&2
    exit 1
  }
  cd - >/dev/null
done
gzip -n -9 "$work/runtime.tar"
tar -xzf "$work/runtime.tar.gz" -C "$work"
for lib in libcurl-gnutls.so.4 libldap-2.4.so.2; do
  [[ -f "$work/runtime/$lib" ]]
  readelf -h "$work/runtime/$lib" | grep -q 'Class:.*ELF32'
done
mkdir -- "$2"
mv -- "$work/runtime.tar.gz" "$2/"
cd "$2"
sha256sum runtime.tar.gz | tee SHA256SUMS
