#!/bin/bash
# Run as a Docker operator on Linux. Only an isolated, empty cluster is created.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=${1:?Path to Erupe stage}
area=$(mktemp -d)
id=
cleanup() {
  if [[ -n "$id" ]]; then docker stop -t 4 "$id" >/dev/null 2>&1 || true; fi
  rmdir "$area/socket" "$area"
}
trap cleanup EXIT
# The parent is 0700. Only the current operator and the container can reach this socket.
mkdir -m777 "$area/socket"
image=postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93
listen=
if [[ -n "${2:-}" ]]; then listen=127.0.0.1; fi
id=$(docker run --detach --rm --network none --user postgres --memory 512m --cpus 1 --pids-limit 80 \
  --cap-drop ALL --security-opt no-new-privileges --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=256m,uid=70,gid=70,mode=0700 \
  --mount type=bind,source="$area/socket",destination=/var/run/postgresql \
  -e POSTGRES_HOST_AUTH_METHOD=trust "$image" postgres -c listen_addresses="$listen")
for i in {1..45};do
  docker inspect "$id" >/dev/null || exit 1
  if docker exec "$id" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -qh /var/run/postgresql'; then break; fi
  sleep 1
done
docker exec "$id" sh -ec 'printf "local all postgres trust\nlocal all all scram-sha-256\nhost all all 127.0.0.1/32 scram-sha-256\n" > "$PGDATA/pg_hba.conf"; pg_ctl reload'
sleep 1
python3 -B "$here/erupe_room_check.py" "$root" "$area/socket" "$id"
if [[ -n "$listen" ]]; then
  python3 -B "$here/erupe_boot_check.py" "$root" "$area/socket" "$id" "$2"
fi
