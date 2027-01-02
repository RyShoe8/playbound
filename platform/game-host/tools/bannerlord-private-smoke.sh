#!/bin/bash
# Validate Linux multiplayer loading without credentials, service registration or
# network access. The second argument is a verified Microsoft ASP.NET Core
# runtime extraction. See catalog-startup-smoke.md.
set -euo pipefail
ulimit -c 0
[[ "$(id -u)" != 0 && "$(ls -A /sys/class/net)" == lo ]]
[[ "${1:-}" =~ ^/opt/playbound-host/staging/[A-Za-z0-9_.-]+/games/mount-and-blade-ii-bannerlord$ ]]
[[ "$(realpath -- "$1")" == "$1" && -d "${2:?runtime directory required}" ]]
work=$(mktemp -d /tmp/playbound-bannerlord.XXXXXXXX)
export HOME="$work" DOTNET_CLI_HOME="$work"
cp -a --no-preserve=ownership --reflink=auto -- "$1" "$work/room"
frameworks="$(realpath -- "$2")/shared"
patch="${3:-8.0.33}"
[[ "$patch" == 8.0.33 || "$patch" == 8.0.34 ]]
sourceRuntime="$frameworks/Microsoft.AspNetCore.App/$patch"
cd "$work/room/bin/Linux64_Shipping_Server"
[[ -f "$sourceRuntime/Microsoft.AspNetCore.dll" && -d dotnet/shared/Microsoft.NETCore.App/8.0.33 ]]
[[ ! -e dotnet/shared/Microsoft.AspNetCore.App ]]
# Use the matching servicing patch only in this disposable game copy.
if [[ "$patch" != 8.0.33 ]]; then
  core="$frameworks/Microsoft.NETCore.App/$patch"
  [[ -f "$core/libcoreclr.so" && ! -e "dotnet/shared/Microsoft.NETCore.App/$patch" ]]
  cp -a --no-preserve=ownership -- "$core" dotnet/shared/Microsoft.NETCore.App/
fi
mkdir dotnet/shared/Microsoft.AspNetCore.App
cp -a --no-preserve=ownership -- "$sourceRuntime" dotnet/shared/Microsoft.AspNetCore.App/
if [[ -e logs ]]; then mv logs oldlogs; fi
python3 - <<'PY'
import json
from pathlib import Path
config = Path("TaleWorlds.Starter.DotNetCore.Linux.runtimeconfig.json")
doc = json.loads(config.read_text())
runtime = doc["runtimeOptions"]
if runtime.get("tfm") != "net8.0" or "frameworks" in runtime or runtime["framework"]["name"] != "Microsoft.NETCore.App":
    raise ValueError("Unexpected launcher runtime. Recheck the dedicated server package.")
runtime["frameworks"] = [runtime.pop("framework"), {"name":"Microsoft.AspNetCore.App", "version":"8.0.0"}]
config.write_text(json.dumps(doc))
PY
# The Linux starter takes the game port, name and index as one option.
timeout -k 3 60 bash start_linux_server.sh '_MODULES_*Native*Multiplayer*_MODULES_' \
  /dedicatedcustomserverconfigfile ds_config_sample_battle.txt \
  /dedicatedcustomserver 28410 PrivateTrial 0 /playerhosteddedicatedserver \
  </dev/null >"$work/output" 2>&1
log=logs/rgl_log_0.txt
if grep -Eq 'ReflectionTypeLoadException|Multiplayer could not be loaded|Messagebox .Error.|Cannot find:' "$log"; then
  echo "Multiplayer package failed to load" >&2
  exit 1
fi
grep -q 'bannerlord-service-discovery' "$log"
grep -q 'Closing log file' "$log"
echo '{"game":"mount-and-blade-ii-bannerlord","privateOnly":true,"moduleLoaded":true,"serviceDiscoveryReached":true,"onlineVerified":false}'
