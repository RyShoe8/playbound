#!/bin/bash
set -euo pipefail
. /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 && $(uname -m) == x86_64 ]]
export DEBIAN_FRONTEND=noninteractive
if ! dpkg -s openarena-server 2>/dev/null | grep -q 'Status: install ok installed'; then
  systemctl mask openarena-server.service
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install openarena-server python3
fi
# Opens the game keys that owners send to this machine.
if ! command -v openssl >/dev/null; then
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install openssl
fi
id pbhost >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/playbound --shell /usr/sbin/nologin pbhost
test -x /usr/games/openarena-server

# Only the managed instance should bind the game port.
systemctl stop openarena-server.service || true
systemctl mask openarena-server.service
cat > /etc/systemd/system/playbound-local.service <<'UNIT'
[Unit]
Description=PlayBound local game host
After=network.target

[Service]
User=pbhost
RuntimeDirectory=playbound-local
RuntimeDirectoryMode=0700
WorkingDirectory=/var/lib/playbound
ExecStart=/usr/local/bin/playbound-agent serve
Restart=on-failure
KillMode=mixed
TimeoutStopSec=180
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/playbound
ProtectHome=yes
# A share of this machine, so larger PCs and cloud plans can run larger games.
MemoryMax=85%
OOMPolicy=continue
LimitFSIZE=34359738368
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
binary=/usr/local/bin/playbound-agent
python3 -c 'import ast, pathlib; ast.parse(pathlib.Path("/usr/local/bin/playbound-agent.new").read_text())'
if test -f "$binary"; then cp "$binary" "$binary.previous"; fi
chmod 0755 "$binary.new"
mv "$binary.new" "$binary"
systemctl daemon-reload
systemctl enable playbound-local.service
systemctl reset-failed playbound-local.service || true
if systemctl restart playbound-local.service; then
  for n in {1..30}; do
    if test -S /run/playbound-local/control && echo '{"action":"status"}' | runuser -u pbhost -- "$binary" | grep -q '"rooms"'; then
      exit 0
    fi
    sleep .3
  done
fi
if test -e "$binary.previous"; then
  mv "$binary.previous" "$binary"
  systemctl reset-failed playbound-local.service || true
  systemctl restart playbound-local.service
fi
echo "Agent failed verification. Check the service before retrying." >&2
exit 1
