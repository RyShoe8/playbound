#!/usr/bin/env bash
# Install master-cache tooling on a PlayBound game-host node.
set -euo pipefail
[[ $(id -u) == 0 ]]
source_root=$(cd "$(dirname "$0")/.." && pwd)
agent=/opt/playbound-host/agent
test -f "$agent/installationTargets.js"
getent passwd playbound >/dev/null
install -d -m755 "$agent/rogly-maintenance"
install -m644 "$source_root"/archiveServerMasters.mjs "$agent/"
install -m644 "$source_root"/{archiveSteamMasterFiles.mjs,archiveIsolatedInstallations.mjs} "$agent/rogly-maintenance/"
install -m644 "$source_root"/tools/{steam-master-pack.py,steam-master-inventory.py} "$agent/rogly-maintenance/"
install -m755 "$source_root/tools/refresh-rogly-masters.sh" "$agent/rogly-maintenance/"
for helper in steam-room-package rogly-layout-cache build-rogly-master-layouts rogly-master-volume rogly-master-cache provision-rogly-master register-rogly-catalog restore-rogly-steam restore-rogly-portable refresh-rogly-components export-rogly-master-catalog; do
  install -o root -g root -m755 "$source_root/tools/$helper.py" "/usr/local/sbin/pb-$helper"
done
install -m755 "$source_root/tools/register-current-rogly-catalog.sh" /usr/local/sbin/pb-register-current-rogly-catalog
for kind in steam-master-files steam-master-small distro-masters steam-master-inventory master-receipts; do
  install -d -o playbound -g playbound -m750 "/var/lib/playbound-$kind"
done
# The sweep now releases both kinds of cached files, by demand and disk use.
systemctl disable --now playbound-idle-masters.timer 2>/dev/null || true
rm -f /etc/systemd/system/playbound-idle-masters.{service,timer} "$agent/evictIdleMasterFiles.mjs"
# Drop-ins cover volumes that were registered before this version too.
for unit in pb-master-.service usr-local-libexec-.mount; do
  install -d -m755 "/etc/systemd/system/$unit.d"
  install -m644 "$source_root/rogly-systemd/$unit.d/playbound-cache.conf" "/etc/systemd/system/$unit.d/"
done
for unit in "$source_root"/rogly-systemd/*.{service,timer}; do install -m644 "$unit" /etc/systemd/system/; done
systemctl daemon-reload
if [[ ${1:-} == "--publisher" ]]; then
  install -m644 "$source_root"/tools/{stage-portable-master.py,finish-portable-masters.py} "$agent/rogly-maintenance/"
  for directory in portable-master-stage portable-master-registry; do
    install -d -o playbound -g playbound -m750 "/var/lib/playbound-$directory"
  done
  systemctl enable --now playbound-master-{catalog,components,refresh}.timer
fi
systemctl enable --now playbound-master-cache-sweep.timer
