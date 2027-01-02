#!/bin/bash
# Run from a root-only disposable staging directory with agent/, java/ and
# the existing staging EULA file. No production agent or Internet access.
set -euo pipefail
base=$PWD
test "$(stat -c %u:%a "$base")" = "0:700"
test -f "$base/agent/tools/check-private-fleet.py"
test -f "$base/java/server.jar"
grep -qx 'eula=true' "$base/java/eula.txt"
testdir=$(mktemp -d "$base/tenant-XXXXXXXX")
cd "$testdir"
for i in 40261 40262 40263; do
 if getent passwd "$i" || getent group "$i" || pgrep -u "$i";then exit 2;fi
done
mkdir -m 750 sockets state state/enrollment
chown 40261:40261 state state/enrollment
chgrp 40261 sockets
python3 - <<'PY'
from pathlib import Path
import secrets,os,json
def config(file,content,group):
 p=Path(file);p.write_text(content);p.chmod(0o640);os.chown(p,0,group)
rows=[]
for n in range(2):
 sid=secrets.token_hex(12)
 key=secrets.token_hex(32)
 d=Path('sockets')/sid
 d.mkdir();os.chown(d,40262+n,40261);d.chmod(0o2750)
 Path('state/enrollment',sid+'.available').touch()
 rows.append(dict(id=sid,pool=True,region='staging',maxSlots=5,game='minecraft-java',internalPort=32930,port=35001+n,host='127.0.0.1',secret=key))
 config('worker'+str(n),f'PLAYBOUND_PRIVATE_ROOM_ID={sid}\nPLAYBOUND_PRIVATE_ROOM_GAME=minecraft-java\nPLAYBOUND_PRIVATE_SOCKET=1\nPLAYBOUND_MINECRAFT_JAVA_STAGING=1\nGAME_HOST_SECRET={key}\n',40262+n)
config('fleet',json.dumps(rows),40261)
PY
common=(systemd-run --collect --quiet -p ProtectProc=invisible -p NoNewPrivileges=yes -p PrivateNetwork=yes -p InaccessiblePaths=-/etc/playbound-network -p InaccessiblePaths=-/run/playbound-network -p TasksMax=200 -p CPUQuota=135% -p PrivateTmp=yes -p ProtectHome=yes -p ProtectSystem=strict -p MemoryMax=2600M -p RuntimeMaxSec=360 -p WorkingDirectory=/tmp --setenv=HOME=/tmp --setenv=GAME_HOST_PUBLIC_IP=127.0.0.1 --setenv=GAME_HOST_BIND_ADDRESS=127.0.0.1 --setenv=GAME_HOST_STATE_DIR=/tmp/state --setenv=GAME_HOST_MANAGED_LOG_DIR=/tmp/logs --setenv=GAME_HOST_GAMES_DIR=/srv/games)
units=()
trap 'for unit in "${units[@]}";do systemctl stop "$unit" || :;done' EXIT
for n in 0 1;do
 sid=$(cut -d= -f2 < "worker$n"|head -1)
 uid=$((40262+n))
 unit=pb-staged-$sid
 "${common[@]}" --unit="$unit" -p EnvironmentFile="$PWD/worker$n" -p BindReadOnlyPaths="$base/agent:/srv/pb-agent $base/java:/srv/games/minecraft-java /opt/playbound-host/jre:/srv/jre" -p BindPaths="$PWD/sockets/$sid:/run/playbound-private/$sid" /usr/bin/setpriv --reuid="$uid" --regid="$uid" --clear-groups /bin/bash -ec 'systemd-socket-activate --listen="/run/playbound-private/$PLAYBOUND_PRIVATE_ROOM_ID/game.sock" /usr/lib/systemd/systemd-socket-proxyd 127.0.0.1:32930 & exec /usr/bin/node /srv/pb-agent/index.js'
 units+=("$unit")
done
for n in $(seq 1 24); do
 if [[ $(find sockets -name agent.sock -type s|wc -l) = 2 ]]; then break;fi
 sleep 1
done
for sock in sockets/*/game.sock;do chmod 660 "$sock";done
find sockets -type s -printf '%u %g %m\n'
"${common[@]}" --wait --pipe -p BindPaths="$PWD/state:/tmp/state" -p BindReadOnlyPaths="$base/agent:/srv/pb-agent $PWD/sockets:/run/playbound-private $PWD/fleet:/srv/fleet" /usr/bin/setpriv --reuid=40261 --regid=40261 --clear-groups /usr/bin/python3 -u - < "$base/agent/tools/check-private-fleet.py"
