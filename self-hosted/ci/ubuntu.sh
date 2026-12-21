#!/bin/bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${PB_RUNNER_ENVIRONMENT:-} == github-hosted ]]
# Disposable runner only. No production registration or external connector.
node -e "process.stdout.write(require('./launcher/services/selfHosted/remote').bootstrap())" | sudo bash -se
operate() {
  printf '%s\n' "$1" | sudo -u pbhost /usr/local/bin/playbound-agent | python3 -c '
import json,sys
data=json.load(sys.stdin)
assert "error" not in data,data.get("error")
if sys.argv[1]=="stopped":
    assert not data["rooms"]
else:
    assert data["rooms"][0]["state"]=="online"
    assert data["rooms"][0]["map"]==sys.argv[1]
' "$2"
}
operate '{"action":"start"}' oa_dm1
operate '{"action":"map","map":"oa_dm2"}' oa_dm2
sudo systemctl restart playbound-local.service
for i in {1..20}; do
  if operate '{"action":"status"}' oa_dm2; then break; fi
  sleep 1
done
operate '{"action":"status"}' oa_dm2
operate '{"action":"stop"}' stopped
room_exit=0
if [[ ${PB_ALL_ROOMS:-} == true ]]; then
  node self-hosted/ci/rooms.cjs || room_exit=$?
fi
sudo systemctl disable --now playbound-local.service
sudo unlink /etc/systemd/system/playbound-local.service
sudo unlink /usr/local/bin/playbound-agent
sudo unlink /etc/systemd/system/playbound-connector.service
sudo unlink /usr/local/bin/playbound-connector
sudo systemctl daemon-reload
test ! -S /run/playbound-local/control
test -d /var/lib/playbound
exit "$room_exit"
