#!/usr/bin/env bash
# Run as the unprivileged game-host service with its signing environment.
set -euo pipefail
agent=/opt/playbound-host/agent
state=/var/lib
# The initial migration and daily publisher share immutable objects. Avoid
# racing their installation inventories or causing duplicate upstream scans.
for unit in pb-steam-master-archive-20261213 pb-steam-master-small-20261213 pb-distro-masters-20261213 playbound-master-archive-20261213; do
  if systemctl is-active --quiet "$unit"; then exit 0; fi
done
python3 "$agent/rogly-maintenance/steam-master-inventory.py" "$state/playbound-steam-master-inventory"
touch "$state/playbound-steam-master-inventory/complete-ready"
if [[ ! -e "$state/playbound-steam-master-inventory/complete" ]]; then
  cp "$state/playbound-steam-master-inventory/complete-ready" "$state/playbound-steam-master-inventory/complete"
fi
STATE_DIRECTORY="$state/playbound-steam-master-files" node "$agent/rogly-maintenance/archiveSteamMasterFiles.mjs"
STATE_DIRECTORY="$state/playbound-steam-master-small" node "$agent/rogly-maintenance/archiveSteamMasterFiles.mjs" --small
STATE_DIRECTORY="$state/playbound-distro-masters" node "$agent/rogly-maintenance/archiveSteamMasterFiles.mjs" --packages
STATE_DIRECTORY="$state/playbound-master-receipts" node "$agent/rogly-maintenance/archiveIsolatedInstallations.mjs"
STATE_DIRECTORY="$state/playbound-master-receipts" node "$agent/rogly-maintenance/archiveIsolatedInstallations.mjs" --engines
