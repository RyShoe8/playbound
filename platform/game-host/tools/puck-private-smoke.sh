#!/usr/bin/env bash
# Private Puck readiness test. Steam needs outbound access, so this intentionally
# runs separately from the offline catalog tests. No ports are published.
set -euo pipefail
game="$(realpath "${1:?Pass the staged Linux Puck directory}")"
slots="${2:-6}"
[[ "$slots" == 6 || "$slots" == 10 ]]
[[ -x "$game/Puck" && -f "$game/server_config.json" && -f "$game/steam_appid.txt" ]]
[[ "$(tr -d '[:space:]' < "$game/steam_appid.txt")" == 2994020 ]]
# Only use a clean, stock application folder. Never copy host account state.
docker run --rm -i --pull=never --user=65534:65534 --network=bridge \
  --memory=2g --cpus=1.4 --pids-limit=160 --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges --tmpfs /tmp:rw,exec,nosuid,nodev,size=600m \
  --mount "type=bind,src=$game,dst=/game,readonly" \
  --mount type=bind,src=/etc/ssl/certs/ca-certificates.crt,dst=/etc/ssl/certs/ca-certificates.crt,readonly \
  ubuntu:24.04 bash -c "$(cat <<'PUCK'
set -euo pipefail
# The backend keys even unlisted servers by public IP and game port.
# A distinct Docker network namespace alone does not isolate registration.
port=30609
if [[ "$2" == 1 && "$1" == 10 ]]; then port=30610; fi
hex=$(printf '%04X' "$port")
listening() {
  grep -qs "^[[:space:]]*[0-9]*: [0-9A-F]*:$hex " /proc/net/udp &&
    grep -qs "^[[:space:]]*[0-9]*: [0-9A-F]*:$hex .* 0A " /proc/net/tcp
}
mkdir /tmp/server
cd /tmp/server
cp -r /game/Puck /game/Puck_Data /game/*.so /game/*.so.0 /game/steam_appid.txt .
export HOME="$PWD" LD_LIBRARY_PATH="$PWD:$PWD/Puck_Data/Plugins/AnyCPU"
# Use only stock settings and an ephemeral password. The engine writes its
# configuration to the log, which must remain inside the container.
umask 077
cat >server_config.json <<JSON
{"port":$port,"name":"PlayBound private test","maxPlayers":$1,
 "password":"$(cat /proc/sys/kernel/random/uuid)","tickRate":200,
 "isPublic":false,"useVoip":false,"useWhitelist":false,"mods":[],
 "gameMode":"public","level":"default","approvalTimeout":8}
JSON
timeout -k 3 65 ./Puck -batchmode -nographics -logFile /tmp/puck.log >/tmp/output 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true' EXIT
for i in {1..50}; do
  sleep 1
  if ! kill -0 "$pid" 2>/dev/null; then
    if grep -Fqs 'Server with same IP address and port already exists' /tmp/puck.log; then
      echo "Puck rejected duplicate registration on port $port" >&2
    fi
    break
  fi
  if grep -qs 'Connected to Steam' /tmp/puck.log &&
     grep -qs "ready to accept clients on .*:$port!" /tmp/puck.log &&
     listening; then
    if [[ "$2" == 1 ]]; then
      echo "READY $(readlink /proc/self/ns/net)"
      read -rt 40 action
      [[ "$action" == recheck ]]
      kill -0 "$pid"
      listening
    fi
    kill -TERM "$pid"
    wait "$pid" || [[ $? == 143 ]]
    trap - EXIT
    ! grep -qs ":$hex " /proc/net/udp || exit 1
    ! grep -qs ":$hex .* 0A " /proc/net/tcp || exit 1
    echo "Steam and TCP/UDP startup passed on $port. Requested $1 slots. Player count remains unverified."
    exit 0
  fi
done
echo 'Puck did not reach Steam and game readiness within the test window.' >&2
exit 1
PUCK
)" bash "$slots" "${PB_PAIR_CHECK:-0}"
