#!/bin/bash
# Install pinned dependencies without enabling sales, opening ports or starting a room.
set -euo pipefail
test "$(id -u)" = 0
here=$(cd "$(dirname "$0")" && pwd)
source_dir=$(realpath "${1:?release source directory}")
dest=/opt/playbound-frontier
test ! -e "$dest" && test ! -L "$dest" || { echo "Existing installation. Stop and archive it first." >&2; exit 1; }
python3 -I -c 'import psycopg2,bcrypt'
id playbound >/dev/null
docker image inspect postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93 >/dev/null
docker image inspect sha256:fe81560990fae86dc4743202b2cb4d3df98d0bcf949173cecef15ce1127ef852 >/dev/null
stage=$(mktemp -d /opt/frontier-prep-XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
chmod 755 "$stage"
install -d -m700 -o playbound "$stage/work"
for name in frontier_runtime.py pending_room_assets.py erupe_rooms.py frontier_supervisor.py frontier_proxy.py; do
  install -m555 "$here/$name" "$stage/$name"
done
for file in SCHEMA.sql erupe-Linux-amd64.zip quests.7z; do
  install -m440 -g playbound "$source_dir/$file" "$stage/$file"
done
(
  cd "$stage"
  runuser -u playbound -- python3 -EBs -c 'from frontier_runtime import assemble,Path;assemble(Path.cwd(),Path.cwd()/"work/master")'
)
mv "$stage/work/master" "$stage/master"
rmdir "$stage/work"
chown -hR root:root "$stage/master"
chmod -R a+rX,go-w "$stage/master"
chmod 555 "$stage/master/erupe-ce"
chmod 400 "$stage"/{SCHEMA.sql,erupe-Linux-amd64.zip}
rm "$stage/quests.7z"
mv -T "$stage" "$dest"
trap - EXIT
install -m644 "$here"/playbound-frontier{.socket,@.service} /etc/systemd/system/
systemctl daemon-reload
echo "Installed offline. Configure FRONTIER_PUBLIC_IP in /etc/playbound-frontier.env before enabling the socket."
