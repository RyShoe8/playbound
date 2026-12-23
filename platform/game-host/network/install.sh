#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
command -v nft >/dev/null || apt-get install -y nftables
# Prevent a stale runtime copy on upgrades.
python3 -I -B -c "import ast; ast.parse(open('leases.py').read())"
install -d -o root -g root -m 755 /etc/playbound-network
install -m 644 dispatch.py protection.py leases.py room-ports.json /etc/playbound-network/
install -m 644 90-playbound-ports.conf /etc/sysctl.d/
sysctl -q -p /etc/sysctl.d/90-playbound-ports.conf
install -m 644 playbound-network-alerts.service playbound-protection.service playbound-network.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable playbound-network
systemctl restart playbound-network
systemctl enable playbound-network-alerts playbound-protection
systemctl restart playbound-protection playbound-network-alerts
touch /etc/playbound-network/enabled
