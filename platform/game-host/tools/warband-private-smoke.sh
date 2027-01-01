#!/usr/bin/env bash
# Two private Native servers on one Linux host. Bind checks alone cannot
# certify the advertised limits, real players or permissions for rentals.
set -euo pipefail
[[ $EUID -ne 0 && "${PLAYBOUND_CATALOG_STAGING:-}" == 1 ]]
[[ "$(ls /sys/class/net)" == lo && -z "$(ip route show default)" ]]
src="$(realpath "${GAME_HOST_GAMES_DIR:?}/mount-and-blade-warband/mb_warband_dedicated_1174/Mount&Blade Warband Dedicated")"
[[ -f "$src/mb_warband_dedicated.exe" && -f "$src/Sample_Deathmatch.txt" && -d "$src/Modules/Native" ]]
umask 077
work="$(mktemp -d /tmp/pb-warband.XXXXXXXX)"
export HOME="$work" WINEARCH=win32 WINEPREFIX="$work/prefix" WINEDEBUG=-all DISPLAY=:91
cd "$work"
Xvfb :91 -screen 0 1024x768x24 -nolisten tcp >x.log 2>&1 &
display=$!
cleanup() {
  # This prefix and display exist only for this trial. Never stop a shared Wine service.
  wineserver -k >/dev/null 2>&1 || :
  kill "$display" 2>/dev/null || :
  cd /
  [[ "$work" == /tmp/pb-warband.???????? && "$(realpath "$work")" == "$work" ]] && rm -rf -- "$work"
}
trap cleanup EXIT
wineboot -u >boot.log 2>&1
wineserver -w
for port in 38740 38742; do
  slots=6
  if [[ $port == 38742 ]]; then slots=10; fi
  [[ -z "$(ss -Hlun "sport = :$port")" ]]
  cp -r "$src" "$port"
  (
    cd "$port"
    chmod u+w .
    # The original archive contains historic logs. Only trust a fresh one.
    if [[ -d Logs ]]; then mv Logs old-logs; fi
    mkdir Logs
    if [[ -f rgl_log.txt ]]; then mv rgl_log.txt old-log.txt; fi
    sed -e "s/^set_max_players .*/set_max_players $slots $slots\\r/" \
        -e "s/^set_port .*/set_port $port\\r/" \
        -e "s/^set_steam_port .*/set_steam_port $((port+1))\\r/" \
        -e 's/^set_add_to_game_servers_list .*/set_add_to_game_servers_list 0\r/' Sample_Deathmatch.txt >private.txt
    grep -q "^set_max_players $slots $slots[[:space:]]*$" private.txt
    exec script -qefc 'wine mb_warband_dedicated.exe -r private.txt -m Native' /dev/null
  ) < <(sleep 75) >"$port.log" 2>&1 &
done
ready() {
  ss -Hlunp "sport = :$1" | grep -q 'mb_warband_dedi' &&
    grep -q 'SERVER has joined' "$1"/Logs/server_log*.txt 2>/dev/null
}
samples=0
for i in {1..28}; do
  sleep 2
  if ready 38740 && ready 38742; then
    samples=$((samples+1))
    if [[ $samples == 4 ]]; then
      echo "Native started two private servers with fresh logs on separate UDP ports. Capacity unverified."
      exit 0
    fi
  else
    samples=0
  fi
done
echo "Failed to verify simultaneous Warband startup" >&2
exit 1
