#!/usr/bin/env bash
# Run only inside an unprivileged PrivateNetwork + PrivateTmp smoke service.
# Only Argonne reports capacity. BROKE PROTOCOL checks startup alone.
set -euo pipefail
[[ $EUID -ne 0 && "${PLAYBOUND_CATALOG_STAGING:-}" == 1 ]]
[[ "$(ls /sys/class/net)" == lo && -z "$(ip route show default)" ]]
agent="$(cd "$(dirname "$0")/.." && pwd -P)"
slug=${1:?Pass a staged game slug}
slots=${2:-6}
[[ "$slots" == 6 || "$slots" == 10 ]]
case "$slug" in
  broke-protocol|operation-harsh-doorstop) ;;
  *) echo "Unexpected startup-only test" >&2; exit 2 ;;
esac
root="$(realpath "${GAME_HOST_GAMES_DIR:?}/$slug")"
umask 077
work="$(mktemp -d /tmp/pb-boot.XXXXXXXX)"
export HOME="$work"
cd "$work"
pid=
cleanup() {
  if [[ -n "$pid" ]]; then
    kill -TERM "$pid" 2>/dev/null || :
    wait "$pid" || :
  fi
  cd /
  rm -rf -- "$work"
}
trap cleanup EXIT
udp() { [[ -n "$(ss -Hlun "sport = :$1")" ]]; }
tcp() { [[ -n "$(ss -Hltn "sport = :$1")" ]]; }

case "$slug" in
  broke-protocol)
    cp -r "$root/." .
    chmod u+x bpgameserver.x86_64
    # This file contains comments, despite the JSON extension.
    sed -i -e 's/"players": 16,/"players": '"$slots"',/' \
      -e 's/"port": 5557,/"port": 28600,/' -e 's/"hostName": "",/"hostName": "127.0.0.1",/' \
      -e 's/"whitelist": false,/"whitelist": true,/' settings.json
    for setting in '"players": '"$slots" '"port": 28600' '"hostName": "127.0.0.1"' '"whitelist": true'; do
      [[ "$(grep -Fc "  $setting," settings.json)" == 1 ]]
    done
    timeout -k 6 150 ./bpgameserver.x86_64 -batchmode -nographics \
      -ignorePlugins '!WarSource#:Other:Plugins:Here' -logFile "$work/boot.log" >console.log 2>&1 &
    pid=$!
    ready() {
      grep -Fqs 'Ready to serve clients on UDP port: 28600' boot.log &&
        grep -Fqs 'Map: Default' boot.log && udp 28600
    }
    released() { ! udp 28600 && ! udp 28601; }
    ;;
  operation-harsh-doorstop)
    mkdir -p .steam/sdk64 HarshDoorstop/Saved/Config/LinuxServer
    ln -s "$root/Engine" Engine
    ln -s "$root/Engine/Binaries/ThirdParty/Steamworks/Steamv157/x86_64-unknown-linux-gnu/steamclient.so" .steam/sdk64/
    ln -s "$root/HarshDoorstop/Content" HarshDoorstop/
    cp -r "$root/HarshDoorstop/Binaries" HarshDoorstop/
    pass="$(openssl rand -hex 16)"
    cat > HarshDoorstop/Saved/Config/LinuxServer/Game.ini <<INI
[/script/rcon.rconserversystem]
bEnabled=True
ListenPort=28672
Password=$pass
MaxActiveConnections=4
MaxAuthAttempts=3
INI
    timeout -k 6 65 HarshDoorstop/Binaries/Linux/HarshDoorstopServer-Linux-Shipping HarshDoorstop \
      "Argonne?MaxPlayers=$slots?bIsLanMatch=True?bShouldAdvertise=False" \
      -Port=28670 -QueryPort=28671 -SteamServerName=PlayBoundTest -log -stdout -unattended -NoSound >boot.log 2>&1 &
    pid=$!
    ready() {
      grep -Fqs 'Match State Changed from EnteringMap to WaitingToStart' boot.log &&
        udp 28670 && udp 28671 && tcp 28672
    }
    released() { ! udp 28670 && ! udp 28671 && ! tcp 28672 && ! udp 14001; }
    ;;
esac
for i in {1..130}; do
  sleep 1
  kill -0 "$pid" || break
  if ready; then
    if [[ "${PB_PAIR_CHECK:-}" == 1 ]]; then
      echo "READY $(readlink /proc/self/ns/net)"
      read -rt 110 action
      [[ "$action" == recheck ]]
      kill -0 "$pid"
      ready
    fi
    if [[ "$slug" == operation-harsh-doorstop ]]; then
      (cd "$agent" && PB_TRIAL_PASS="$pass" PB_TRIAL_SLOTS="$slots" node --input-type=module -e '
        import assert from "node:assert/strict";
        import { readArgonneRoom } from "./tools/argonne-room.mjs";
        for (let i = 0; i < 2; i++) {
          const room = await readArgonneRoom(process.env.PB_TRIAL_PASS);
          assert.deepEqual(room, {players:0, bots:0, maxPlayers:Number(process.env.PB_TRIAL_SLOTS)});
        }
      ')
      grep -Fq 'Connected/Authorized' HarshDoorstop/Saved/Logs/HarshDoorstop.log
    fi
    kill -TERM "$pid"
    wait "$pid" || [[ $? == 143 ]]
    pid=
    released
    if [[ "$slug" == operation-harsh-doorstop ]]; then
      echo "$slug Argonne confirmed 0/$slots twice and released its sockets."
    else
      echo "$slug started and released its sockets. Requested $slots slots. Capacity unverified."
    fi
    exit 0
  fi
done
echo "$slug did not pass private startup" >&2
exit 1
