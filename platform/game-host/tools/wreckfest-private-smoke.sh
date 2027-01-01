#!/bin/bash
# Use a fresh loopback-only service and Xvfb. Never touch an enrolled room.
set -euo pipefail
[[ $EUID -ne 0 && "$(ls -A /sys/class/net)" == lo && -n "${DISPLAY:-}" ]]
[[ "$PWD" =~ ^/opt/playbound-host/staging/[A-Za-z0-9_.-]+$ && "${1:-}" =~ ^(6|10)$ ]]
src="$PWD/games/wreckfest"
[[ "$(realpath "$src")" == "$src" && "$(tr -d '[:space:]' <"$src/steam_appid.txt")" == 228380 ]]
export QUERY="$(realpath "$(dirname "$0")/../a2sQuery.js")"
umask 077
HOME=$(mktemp -d /tmp/pb-wreckfest.XXXXXXXX)
export HOME WINEARCH=win64 WINEPREFIX="$HOME/wine" WINEDEBUG=-all WINEDLLOVERRIDES=mscoree,mshtml=
mkdir "$HOME/room"
cd "$HOME/room"
cp "$src"/*.dll "$src"/Wreckfest_x64.exe "$src"/steam_appid.txt .
ln -s "$src/data" "$src/00__wreckfest__" "$src/01__wreckfest__" .
cp -r "$src/wrapper" .
sed -E -e "s/^max_players=.*/max_players=$1\r/" -e 's/^server_name=.*/server_name=PrivateTrial\r/' \
  -e 's/^exclude_from_quickplay=.*/exclude_from_quickplay=1\r/' "$src/initial_server_config.cfg" >trial.cfg
for setting in max_players="$1" bots=0 query_port=27016 game_port=33540 log=log.txt; do
  tr -d '\r' <trial.cfg | grep -Fx "$setting" >/dev/null
done
bound() { ss -Huln "sport = :$1" | grep -q .; }
for port in 33540 27016; do if bound "$port"; then exit 1; fi; done
wine Wreckfest_x64.exe -s server_config=trial.cfg >"$HOME/wine.log" 2>&1 &
pid=$!
# Only this new prefix, even on timeout. Require a clean exit before success.
trap 'wineserver -k || true' EXIT
for i in {1..60}; do
  kill -0 "$pid"
  if xdotool search --onlyvisible --name 'Fatal error' >/dev/null; then exit 1; fi
  if grep -qF 'Server connected.' log.txt 2>/dev/null && bound 27016 && bound 33540; then break; fi
  sleep 1
done
grep -qF 'Server connected.' log.txt
bound 27016
bound 33540
window=$(xdotool search --onlyvisible --name '^Wreckfest .*Dedicated Server$')
[[ "$window" =~ ^[0-9]+$ ]]
xdotool windowfocus --sync "$window"
command_in_room() {
  [[ "$(xdotool getwindowfocus)" == "$window" ]]
  xdotool type --delay 80 "$1"
  xdotool key Return
}
probe() {
  node --input-type=module -e '
    const {queryA2sOccupancy} = await import(process.env.QUERY);
    const count = await queryA2sOccupancy(27016, {appId:228380});
    console.log(JSON.stringify({steamQuery:count}));'
}
probe
command_in_room list
sleep 2
if grep -qF 'has joined.' log.txt; then exit 1; fi
command_in_room /bot
for i in {1..15}; do
  if grep -qF 'has joined.' log.txt; then break; fi
  sleep 1
done
[[ "$(grep -cF 'has joined.' log.txt)" == 1 ]]
command_in_room list
sleep 2
probe
if [[ "${PLAYBOUND_WRECKFEST_CAPTURE:-}" == 1 ]]; then
  import -window "$window" -depth 8 "$HOME/roster.png"
  printf 'Wreckfest console (PNG): '
  base64 -w0 "$HOME/roster.png"
  printf '\n'
fi
if [[ "${PB_PAIR_CHECK:-}" == 1 ]]; then
  echo "READY $(readlink /proc/self/ns/net)"
  read -rt 110 action
  [[ "$action" == recheck ]]
  kill -0 "$pid"
  bound 27016
  bound 33540
fi
command_in_room exit
for i in {1..50}; do kill -0 "$pid" 2>/dev/null || break; sleep .3; done
if kill -0 "$pid" 2>/dev/null; then echo "Server failed to exit" >&2; exit 1; fi
wait "$pid"
for port in 33540 27016; do if bound "$port"; then exit 1; fi; done
printf '{"game":"wreckfest","privateOnly":true,"requestedSlots":%s,"botJoined":true,"portsReleased":true,"humanCountVerified":false}\n' "$1"
