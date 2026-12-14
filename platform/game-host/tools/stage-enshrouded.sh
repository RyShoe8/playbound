#!/usr/bin/env bash
# Run as the unprivileged staging account, supplying a dedicated staging directory.
set -euo pipefail
if [[ $# != 1 || $EUID == 0 ]]; then
  echo "Usage: run as the staging user: $0 STAGING_DIRECTORY" >&2
  exit 2
fi
root=$(realpath -e -- "$1")
[[ -d "$root" && -O "$root" ]] || { echo "Staging directory must belong to this user" >&2; exit 1; }
umask 027
exec 9>"$root/.install.lock"
flock -n 9 || { echo "An installation is already in progress" >&2; exit 1; }
export HOME="$root/steam-home"
master="$root/master"
for directory in "$HOME" "$master"; do
  [[ ! -L "$directory" ]]
  mkdir -p -- "$directory"
done
timeout 35m /usr/games/steamcmd +force_install_dir "$master" +login anonymous \
  +@sSteamCmdForcePlatformType windows +app_info_update 1 +app_update 2278520 validate +quit
manifest="$master/steamapps/appmanifest_2278520.acf"
grep -Eq '"appid"[[:space:]]+"2278520"' "$manifest"
grep -Eq '"StateFlags"[[:space:]]+"4"' "$manifest"
file -b -- "$master/enshrouded_server.exe" | grep -q '^PE32+ executable.*x86-64'
grep -E '"(buildid|SizeOnDisk)"' "$manifest"
