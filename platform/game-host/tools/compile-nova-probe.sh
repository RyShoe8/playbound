#!/usr/bin/env bash
# Build only the PlayBound probe, using dependencies from the staged game.
set -euo pipefail
[[ $EUID -ne 0 && "${PLAYBOUND_CATALOG_STAGING:-}" == 1 && "$(ls /sys/class/net)" == lo ]]
here="$(dirname "$(realpath "$0")")"
cd "${GAME_HOST_GAMES_DIR:?}/nova-life-amboise"
export DOTNET_CLI_TELEMETRY_OPTOUT=1
api=$PWD/nova-life_Data/Managed
refs=()
for dep in mscorlib netstandard System System.Core Assembly-CSharp Mirror UnityEngine UnityEngine.CoreModule; do
  refs+=("-r:$api/$dep.dll")
done
compiler="$(dirname "$(realpath "$(command -v dotnet)")")/sdk/$(dotnet --version)/Roslyn/bincore/csc.dll"
mkdir -p fixtures
stage="$(mktemp -d fixtures/build.XXXXXXXX)"
trap 'rm -rf -- "$stage"' EXIT
dotnet "$compiler" -nologo -nostdlib -target:library "${refs[@]}" \
  -out:"$stage/PlayBoundTrial.dll" "$here/PlayBoundTrial.cs"
mv "$stage/PlayBoundTrial.dll" fixtures/
