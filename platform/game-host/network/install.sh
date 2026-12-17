#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
command -v nft >/dev/null || apt-get install -y nftables
# Prevent a stale runtime copy on upgrades.
python3 -I -B -c "import ast; ast.parse(open('leases.py').read())"
install -d -o root -g root -m 755 /etc/playbound-network
install -m 644 leases.py room-ports.json /etc/playbound-network/
install -m 644 playbound-network.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable playbound-network
systemctl restart playbound-network
touch /etc/playbound-network/enabled
