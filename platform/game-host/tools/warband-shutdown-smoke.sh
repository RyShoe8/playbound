#!/bin/bash
# Run only in a fresh loopback-only systemd unit. See catalog-startup-smoke.md.
set -euo pipefail
[[ "$(id -u)" != 0 && "$(ls -A /sys/class/net)" == lo ]]
[[ "${1:-}" =~ ^/opt/playbound-host/staging/[A-Za-z0-9_.-]+/games/mount-and-blade-warband$ ]]
[[ "$(realpath -- "$1")" == "$1" && "${2:-}" =~ ^(6|10)$ ]]
root=$(mktemp -d /tmp/playbound-warband.XXXXXXXX)
export HOME="$root" WINEARCH=win32 WINEPREFIX="$root/wine" WINEDEBUG=-all WINEDLLOVERRIDES=mscoree,mshtml=
cp -a --reflink=auto --no-preserve=ownership -- "$1/mb_warband_dedicated_1174/Mount&Blade Warband Dedicated" "$root/room"
cd "$root/room"
[[ -f Modules/Native/module.ini && -f mb_warband_dedicated.exe ]]
# Start with fresh logs so an old server joining its own mission cannot pass.
mv Logs old-logs
mkdir Logs
sed -E -e "s/^set_max_players .*/set_max_players $2 $2\\r/" \
  -e '/^start/i set_add_to_game_servers_list 0\r\nset_server_name PrivateTrial\r' Sample_Deathmatch.txt > trial.txt
grep -q "^set_max_players $2 $2" trial.txt
export slots="$2"
xvfb-run -a bash -se 3<&0 <<'ROOM'
set -eu
bound() { ss -uln | grep -q ':7240 '; }
! bound || exit 1
wine mb_warband_dedicated.exe -r trial.txt -m Native >"$HOME/wine.log" 2>&1 &
pid=$!
for i in $(seq 1 60); do
  kill -0 "$pid"
  if bound && grep -q 'SERVER has joined the game with ID: 0' Logs/*.txt 2>/dev/null; then break; fi
  sleep 1
done
sleep 4
kill -0 "$pid"
bound
grep -q 'SERVER has joined the game with ID: 0' Logs/*.txt
# The Windows GUI creates a separate console. Use only our own Xvfb window.
window=$(xdotool search --onlyvisible --name 'mb_warband_dedicated.exe$')
[[ "$window" =~ ^[0-9]+$ ]]
xdotool windowfocus --sync "$window"
# These values are reported by the running game. The startup file alone
# doesn't prove they took effect. Only capture this disposable test console.
for command in get_max_players get_add_to_game_servers_list; do
  xdotool type --delay 60 "$command"
  xdotool key Return
  sleep 1
done
if [[ "${PLAYBOUND_WARBAND_CAPTURE:-}" == 1 ]]; then
  import -window "$window" -depth 8 "$HOME/limits.png"
  printf 'Warband console (PNG): '
  base64 -w0 "$HOME/limits.png"
  printf '\n'
fi
if [[ "${PB_PAIR_CHECK:-}" == 1 ]]; then
  echo "READY $(readlink /proc/self/ns/net)"
  read -rt 110 action <&3
  [[ "$action" == recheck ]]
  kill -0 "$pid"
  bound
  [[ "$(xdotool getwindowfocus)" == "$window" ]]
fi
xdotool type --delay 60 exit
xdotool key Return
sleep 2
if kill -0 "$pid" 2>/dev/null; then xdotool key alt+F4; fi
for i in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep .2; done
if kill -0 "$pid" 2>/dev/null; then
  echo "Server did not exit cleanly" >&2
  exit 1
fi
wait "$pid"
for i in $(seq 1 30); do bound || break; sleep .2; done
if bound; then exit 1; fi
printf '{"game":"mount-and-blade-warband","privateOnly":true,"requestedSlots":%s,"missionStarted":true,"udpReleased":true,"playerCountVerified":false}\n' "$slots"
ROOM
