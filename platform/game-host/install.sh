#!/usr/bin/env bash
# Install the PlayBound game-host agent and dedicated binaries on Ubuntu 24.04.
# Run as root on the Contabo VPS:
#   sudo bash install.sh
# Optional: sudo bash install.sh --with-heavy   (legacy; Xonotic installs by default)
# Skip Xonotic with: sudo SKIP_XONOTIC=1 bash install.sh
# ET: Legacy dedicated is installed by default (etlded + etmain assets).
# YSoccer: downloads the PlayBound release jar, or builds from upstream if 404.

set -euo pipefail

WITH_HEAVY=0
PUBLIC_IP="${GAME_HOST_PUBLIC_IP:-}"
for arg in "$@"; do
  case "$arg" in
    --with-heavy) WITH_HEAVY=1 ;;
    --ip=*) PUBLIC_IP="${arg#--ip=}" ;;
  esac
done

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root: sudo bash install.sh"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
AGENT_SRC="$SCRIPT_DIR"
INSTALL_ROOT="/opt/playbound-host"
GAMES_DIR="$INSTALL_ROOT/games"
AGENT_DIR="$INSTALL_ROOT/agent"
ENV_FILE="/etc/playbound-game-host.env"
HOME_DIR="/var/lib/playbound-host"
MIRROR_ARCHIVE_DIR="$INSTALL_ROOT/archive"

export DEBIAN_FRONTEND=noninteractive

echo "==> packages"
apt-get update -y
apt-get install -y --no-install-recommends \
  ca-certificates curl wget unzip tar xz-utils 7zip python3 binutils xvfb xauth xdotool imagemagick bubblewrap util-linux acl \
  ufw jq coturn git \
  openjdk-17-jre-headless \
  openttd \
  hedgewars \
  warzone2100 \
  bzflag-server \
  teeworlds-server \
  supertuxkart \
  openarena-server \
  0ad \
  chocolate-doom

# The Debian openarena-server package enables its own public server on 27960
# as a system service. PlayBound only uses its binary for agent-managed rooms,
# so that service ran unmanaged for weeks; keep it off.
systemctl disable --now openarena-server 2>/dev/null || true

# Optional on some mirrors — do not fail the whole install if missing.
# (wesnoth-server is not one of these: noble has no such package at all, and
# the server it does have is the wrong series. See the Wesnoth block below.)
apt-get install -y --no-install-recommends wesnoth flightgear || true

# ── Battle for Wesnoth: the server has to be the same series as the client ──
#
# Noble packages Wesnoth 1.16 and calls the server wesnoth-1.16-server; there
# is no "wesnoth-server" at all, which is why that install has failed with
# "Unable to locate package" since this box was built. Installing the 1.16
# server would not have helped either: PlayBound's client recipe installs
# 1.18.7, and Wesnoth multiplayer does not cross a series boundary — the room
# would come up and nobody could join it, which is the Warzone version skew
# in a different hat.
#
# 1.18 for noble comes from the Debian/Ubuntu Games Team PPA.
echo "==> Battle for Wesnoth 1.18 dedicated (noble ships 1.16; our clients are 1.18)"
if [[ -x /usr/games/wesnothd-1.18 ]] || command -v wesnothd-1.18 >/dev/null 2>&1; then
  echo "  wesnothd-1.18 already installed"
else
  apt-get install -y --no-install-recommends software-properties-common || true
  if add-apt-repository -y ppa:pkg-games/wesnoth-devel; then
    apt-get update -y
    if apt-get install -y --no-install-recommends wesnoth-1.18-server; then
      echo "  wesnothd-1.18 installed from the Wesnoth PPA"
    else
      echo "  WARN: wesnoth-1.18-server not in the PPA — falling back to 1.16, which 1.18 clients cannot join" >&2
      apt-get install -y --no-install-recommends wesnoth-1.16-server || true
    fi
  else
    echo "  WARN: could not add ppa:pkg-games/wesnoth-devel — Wesnoth rooms will have no server" >&2
  fi
fi

# ── SteamCMD & Source Dedicated Server (TF2 / CS2) runtime ───────────────
#
# SRCDS is a 32-bit binary, so the libraries it needs are the i386 ones. Two
# things were wrong here. The i386 architecture was never enabled, so any
# ":i386" package could not be resolved at all. And libtinfo5/libncurses5
# were asked for as amd64, which is not the arch that needs them — and which
# noble does not carry either way, having moved to ncurses 6.
echo "==> Battle for Wesnoth server config (accept the whole 1.18 series)"
WESNOTH_DIR="$GAMES_DIR/battle-for-wesnoth"
mkdir -p "$WESNOTH_DIR"
#
# wesnothd's versions_accepted defaults to its own exact version, so a 1.18.5
# server refuses a 1.18.7 client over a point release — the room starts and
# nobody can join, which is precisely how Warzone was failing. Widening it to
# the series is what lets any 1.18.x client in, and it costs nothing when the
# versions happen to agree.
#
cat > "$WESNOTH_DIR/wesnothd.cfg" <<'WESNOTHCFG'
# Managed by PlayBound install.sh — edits here are overwritten.
#
# Our clients install whatever 1.18.x the catalog points at, and the packaged
# server is whatever the distro or PPA last shipped. Those drift apart by
# point releases constantly, and wesnothd's default is to accept only its own
# exact version, so this widens it to the series. Crossing a series boundary
# (1.16 to 1.18) genuinely is incompatible and is deliberately not allowed.
versions_accepted="1.18.*"
WESNOTHCFG
echo "  wrote $WESNOTH_DIR/wesnothd.cfg (versions_accepted=1.18.*)"

echo "==> SteamCMD / SRCDS 32-bit runtime"
dpkg --add-architecture i386
apt-get update -y
apt-get install -y --no-install-recommends \
  lib32gcc-s1 lib32stdc++6 lib32z1 \
  libbz2-1.0:i386 libsdl2-2.0-0:i386 \
  || apt-get install -y --no-install-recommends lib32gcc-s1 lib32stdc++6 || true

# libtinfo.so.5 and libncurses.so.5 are what SRCDS wants for its console, and
# noble dropped both. The jammy builds still sit in the Ubuntu pool and install
# beside ncurses 6 without disturbing it. Resolved from the pool index rather
# than pinned, because a pinned point release gets superseded and then 404s.
NCURSES_POOL="http://security.ubuntu.com/ubuntu/pool/universe/n/ncurses/"
NCURSES5_DEBS=()
NCURSES_INDEX="$(curl -fsSL "$NCURSES_POOL" || true)"
for spec in "libtinfo5 amd64" "libtinfo5 i386" "libncurses5 amd64" "libncurses5 i386"; do
  read -r nc_pkg nc_arch <<<"$spec"
  if dpkg-query -W -f='${Status}' "$nc_pkg:$nc_arch" 2>/dev/null | grep -q "install ok installed"; then
    continue
  fi
  # Highest version by dpkg's ordering, not sort -V's: the pool holds both
  # "6.3-2" and "6.3-2ubuntu0.3", and sort -V puts the security update
  # first, which is backwards.
  nc_file=""
  nc_best=""
  while read -r nc_cand; do
    [[ -z "$nc_cand" ]] && continue
    nc_ver="${nc_cand#${nc_pkg}_}"
    nc_ver="${nc_ver%_${nc_arch}.deb}"
    if [[ -z "$nc_best" ]] || dpkg --compare-versions "$nc_ver" gt "$nc_best"; then
      nc_best="$nc_ver"
      nc_file="$nc_cand"
    fi
  done < <(printf '%s' "$NCURSES_INDEX" | grep -oE "${nc_pkg}_[0-9][^\"]*_${nc_arch}[.]deb" | sort -u)
  if [[ -z "$nc_file" ]]; then
    echo "  WARN: no $nc_pkg ($nc_arch) in the Ubuntu pool — SRCDS may not start" >&2
    continue
  fi
  if curl -fL --retry 3 -o "/tmp/$nc_file" "${NCURSES_POOL}${nc_file}"; then
    NCURSES5_DEBS+=("/tmp/$nc_file")
  fi
done
if (( ${#NCURSES5_DEBS[@]} > 0 )); then
  # One apt call, so an i386 package finds the i386 dependency it needs.
  apt-get install -y "${NCURSES5_DEBS[@]}" \
    || echo "  WARN: ncurses 5 compatibility libraries would not install — TF2/CS2 hosting may fail" >&2
  rm -f "${NCURSES5_DEBS[@]}"
fi

# ET: Legacy etlded runtime libraries (Ubuntu 24.04).
apt-get install -y --no-install-recommends \
  libsdl2-2.0-0 libcurl4 libopenal1 libjpeg-turbo8 libpng16-16 libfreetype6 zlib1g \
  || echo "WARN: some ET runtime packages unavailable"

# TES3MP server: everything it links is base system or bundled in its own lib/
# (Boost 1.67), except LuaJIT — the server's whole plugin layer is Lua.
apt-get install -y --no-install-recommends libluajit-5.1-2   || echo "WARN: libluajit-5.1-2 unavailable — TES3MP hosting will fail" >&2

# Luanti was still Minetest on Ubuntu 24.04.
if apt-cache show luanti-server >/dev/null 2>&1; then
  apt-get install -y --no-install-recommends luanti-server
else
  apt-get install -y --no-install-recommends minetest-server || true
fi

# Package units bind UDP 30000 and collide with PlayBound party hosts.
systemctl stop minetest-server.service luanti-server.service 2>/dev/null || true
systemctl disable minetest-server.service luanti-server.service 2>/dev/null || true
# Some distros ship a socket-activated unit instead.
systemctl stop minetest-server.socket luanti-server.socket 2>/dev/null || true
systemctl disable minetest-server.socket luanti-server.socket 2>/dev/null || true
pkill -x minetestserver 2>/dev/null || true
pkill -x luantiserver 2>/dev/null || true
fuser -k 30000/udp 30000/tcp 2>/dev/null || true

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 18 ]]; then
  echo "==> Node.js 20"
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

id -u playbound >/dev/null 2>&1 || useradd --system --home "$HOME_DIR" --shell /usr/sbin/nologin playbound
mkdir -p "$HOME_DIR" "$GAMES_DIR" "$AGENT_DIR" "$MIRROR_ARCHIVE_DIR"
chown -R playbound:playbound "$HOME_DIR" "$MIRROR_ARCHIVE_DIR"
# Archive contents are intentionally public through the read-only mirror
# container, so its top-level directory must be traversable by that service.
chmod 755 "$MIRROR_ARCHIVE_DIR"

echo "==> copy agent"
# Every module index.js imports has to be listed here. This is an explicit list
# rather than a glob, so a newly added file stays invisible until someone adds
# it — and the agent then dies at startup importing a module that was never
# copied. platform/src/lib/gameHost/chain.test.ts checks the two agree.
cp -f "$AGENT_SRC/index.js" "$AGENT_SRC/forgeControl.js" "$AGENT_SRC/forgeRuntime.js" "$AGENT_SRC/forgeGames.json" "$AGENT_SRC/stagingGames.json" "$AGENT_SRC/agentRoutes.js" "$AGENT_SRC/firestormRooms.js" "$AGENT_SRC/roomNetwork.js" "$AGENT_SRC/masterHedgewars.js" "$AGENT_SRC/recipes.js" "$AGENT_SRC/ensureGame.js" \
  "$AGENT_SRC/campaignRouteRooms.js" "$AGENT_SRC/campaignRoutes.json" "$AGENT_SRC/campaignSector.js" "$AGENT_SRC/campaignTracker.json" \
  "$AGENT_SRC/campaignRooms.js" "$AGENT_SRC/campaignDuels.js" "$AGENT_SRC/campaignDuels.json" "$AGENT_SRC/campaignCoop.js" "$AGENT_SRC/campaignCoop.json" "$AGENT_SRC/campaignSquads.json" "$AGENT_SRC/campaign-et.lua" "$AGENT_SRC/campaign-luanti.lua" \
  "$AGENT_SRC/campaignRace.js" "$AGENT_SRC/campaignEclipse.js" "$AGENT_SRC/campaignTee.js" "$AGENT_SRC/campaignTtd.js" "$AGENT_SRC/campaignHyper.js" "$AGENT_SRC/campaignCiv.js" "$AGENT_SRC/campaignHogs.js" "$AGENT_SRC/campaignCurry.js" "$AGENT_SRC/campaign-0ad-host.js" "$AGENT_SRC/campaign-0ad-result.js" "$AGENT_SRC/campaign0adPackage.py" "$AGENT_SRC/campaignTtdPackage.py" \
  "$AGENT_SRC/deusExHx.js" \
  "$AGENT_SRC/hxRuntimeFiles.js" \
  "$AGENT_SRC/crystallizedNexusUpdates.js" \
  "$AGENT_SRC/tiberianDawnHdUpdates.js" \
  "$AGENT_SRC/romanovsVengeanceUpdates.js" \
  "$AGENT_SRC/goldenEyeUpdates.js" \
  "$AGENT_SRC/goldenEyePackage.py" \
  "$AGENT_SRC/goldenEyeRuntime.js" \
  "$AGENT_SRC/sofRuntime.js" \
  "$AGENT_SRC/firestormRuntime.js" \
  "$AGENT_SRC/idleRooms.js" "$AGENT_SRC/frozenRooms.js" "$AGENT_SRC/mwllRuntime.js" "$AGENT_SRC/partyGames.js" "$AGENT_SRC/partyRentals.js" "$AGENT_SRC/partyMaps.json" "$AGENT_SRC/mwllRoom.py" "$AGENT_SRC/warbandRoom.py" "$AGENT_SRC/catalogTrials.js" \
  "$AGENT_SRC/hxUpdates.js" \
  "$AGENT_SRC/hxArchive.py" \
  "$AGENT_SRC/etLegacyInstall.js" "$AGENT_SRC/metrics.js" "$AGENT_SRC/spawnTests.js" \
  "$AGENT_SRC/campaignBuilds.js" "$AGENT_SRC/gameVersions.js" "$AGENT_SRC/rcon.js" "$AGENT_SRC/roomRestart.js" \
  "$AGENT_SRC/startLock.js" "$AGENT_SRC/downloadStream.js" "$AGENT_SRC/s3ArchiveTransfer.js" "$AGENT_SRC/s3ArchiveJobs.js" "$AGENT_SRC/s3ArchiveWorker.js" "$AGENT_SRC/moddbResolve.js" "$AGENT_SRC/moddbResolveWorker.cjs" \
  "$AGENT_SRC/managedRegistry.js" "$AGENT_SRC/managedLogs.js" "$AGENT_SRC/factorioConsole.js" "$AGENT_SRC/privateRoomScope.js" "$AGENT_SRC/privateFleet.js" "$AGENT_SRC/customerIsolation.js" "$AGENT_SRC/customerIdentityProfiles.js" "$AGENT_SRC/runtimeLaunchMode.js" "$AGENT_SRC/customerMigration.js" "$AGENT_SRC/customerRuntime.js" "$AGENT_SRC/customerResourceLimits.js" "$AGENT_SRC/portReadiness.js" "$AGENT_SRC/processMetrics.js" "$AGENT_SRC/a2sQuery.js" "$AGENT_SRC/playerQueries.js" \
  "$AGENT_SRC/communityHostingTick.js" "$AGENT_SRC/rvglDisplay.js" \
  "$AGENT_SRC/dedicatedDataBackups.js" "$AGENT_SRC/worldBackupRunner.js" "$AGENT_SRC/dedicatedDataBackupsWorker.js" "$AGENT_SRC/dedicatedFiles.js" "$AGENT_SRC/savedWorldFolders.js" \
  "$AGENT_SRC/installationTargets.js" "$AGENT_SRC/hostingReadiness.js" "$AGENT_SRC/installationJobs.js" "$AGENT_SRC/coldMasterCache.js" "$AGENT_SRC/installationCache.js" "$AGENT_SRC/installProgress.js" "$AGENT_SRC/steamMasterCache.js" "$AGENT_SRC/provisionPrivateMaster.js" "$AGENT_SRC/volumeLinks.js" "$AGENT_SRC/dailyInstallationUpdates.js" "$AGENT_SRC/manualInstallationUpdates.json" "$AGENT_SRC/installationFailureReports.js" "$AGENT_SRC/etlegacyUpdates.js" "$AGENT_SRC/etlegacyArchive.py" "$AGENT_SRC/etlegacyReleases.json" "$AGENT_SRC/etlegacyManagedFiles.txt" "$AGENT_SRC/openmohaaUpdates.js" "$AGENT_SRC/openmohaaArchive.py" "$AGENT_SRC/openmohaaRelease.json" "$AGENT_SRC/unvanquishedUpdates.js" "$AGENT_SRC/unvanquishedArchive.py" "$AGENT_SRC/unvanquishedReleases.json" "$AGENT_SRC/installationUpdateWorker.js" "$AGENT_SRC/steamInstallationUpdate.js" "$AGENT_SRC/mindustryUpdates.js" "$AGENT_SRC/githubReleaseAssets.js" "$AGENT_SRC/openraUpdates.js" "$AGENT_SRC/openhvUpdates.js" "$AGENT_SRC/openRaAppImageUpdates.js" "$AGENT_SRC/openE2140Updates.js" "$AGENT_SRC/appImageInstallation.js" "$AGENT_SRC/sshArtifactSignature.js" "$AGENT_SRC/hypersomniaUpdates.js" "$AGENT_SRC/assaultcubeUpdates.js" "$AGENT_SRC/nativeArchive.py" "$AGENT_SRC/factorioUpdates.js" "$AGENT_SRC/factorioArchive.py" "$AGENT_SRC/terrariaUpdates.js" "$AGENT_SRC/terrariaArchive.py" "$AGENT_SRC/terraria1458.json" "$AGENT_SRC/nativePackageUpdates.js" "$AGENT_SRC/nativePackageProfiles.json" "$AGENT_SRC/packageNativeArchive.py" "$AGENT_SRC/rimworldUpdates.js" "$AGENT_SRC/rimworldSourceBuild.py" "$AGENT_SRC/rimworldBuild.json" "$AGENT_SRC/rimworldPackages.lock.json" "$AGENT_SRC/reviewedSourceArchive.py" "$AGENT_SRC/fgmsUpdates.js" "$AGENT_SRC/fgmsSourceBuild.py" "$AGENT_SRC/fgmsBuild.json" "$AGENT_SRC/xonoticUpdates.js" "$AGENT_SRC/xonoticArchive.py" "$AGENT_SRC/xonotic086.json" \
  "$AGENT_SRC/gameEnvironment.js" "$AGENT_SRC/customerRedEclipseAssets.json" \
  "$AGENT_SRC/reviewedJavaUpdates.js" "$AGENT_SRC/reviewedJavaProfiles.json" "$AGENT_SRC/customerJavaProfiles.json" "$AGENT_SRC/customerHurryAssets.json" "$AGENT_SRC/customerAssaultCubeAssets.json" "$AGENT_SRC/customerAssaultCubeEngine.json" "$AGENT_SRC/customerXonoticEngine.json" "$AGENT_SRC/customerXonoticAssets.json" "$AGENT_SRC/customerEtlegacyAssets.json" "$AGENT_SRC/customerEtlegacyEngine.json" "$AGENT_SRC/customerOpenMohaaAssets.json" "$AGENT_SRC/customerOpenMohaaEngine.json" "$AGENT_SRC/customerFreedoomAssets.json" "$AGENT_SRC/customerFreedoomEngine.json" "$AGENT_SRC/customerFreecivEngine.json" "$AGENT_SRC/customerFreecivAssets.json" "$AGENT_SRC/customerWarzoneEngine.json" "$AGENT_SRC/customerWarzoneAssets.json" "$AGENT_SRC/customerHypersomniaEngine.json" "$AGENT_SRC/customerTerrariaAssets.json" "$AGENT_SRC/customerFactorioAssets.json" "$AGENT_SRC/customerFactorioEngine.json" "$AGENT_SRC/customerUnvanquishedAssets.json" "$AGENT_SRC/customerOpenRaAssets.json" "$AGENT_SRC/customerRimworldAssets.json" "$AGENT_SRC/customerSs14Assets.json" "$AGENT_SRC/customerTripleaBundle.json" "$AGENT_SRC/customerNecesseAssets.json" "$AGENT_SRC/customerVelorenAssets.json" "$AGENT_SRC/customerBarotraumaAssets.json" "$AGENT_SRC/customerMorrowindAssets.json" "$AGENT_SRC/customerBombsquadAssets.json" "$AGENT_SRC/customerBombsquadEngine.json" "$AGENT_SRC/customerBombsquadPythonAssets.json" "$AGENT_SRC/customerUnturnedAssets.json" "$AGENT_SRC/customerTrackmaniaAssets.json" "$AGENT_SRC/customerTf2Assets.json" "$AGENT_SRC/customerCssAssets.json" "$AGENT_SRC/customerOpenFortressAssets.json" "$AGENT_SRC/customerBattlefieldAssets.json" "$AGENT_SRC/customerCs2Assets.json" "$AGENT_SRC/customerDstAssets.json" "$AGENT_SRC/reviewedJavaArchive.py" \
  "$AGENT_SRC/hurryUpdates.js" "$AGENT_SRC/sourceRuntimeBuilds.json" "$AGENT_SRC/reviewedHostedSourceBuild.py" "$AGENT_SRC/reproducibleFreeciv.py" \
  "$AGENT_SRC/openFortressUpdates.js" "$AGENT_SRC/openFortressPackage.py" "$AGENT_SRC/openFortressRuntime.js" "$AGENT_SRC/trackmaniaRuntime.js" "$AGENT_SRC/combinedArmsUpdates.js" "$AGENT_SRC/spaceStation14Runtime.js" \
  "$AGENT_SRC/pairedRuntimeUpdates.js" "$AGENT_SRC/pairedRuntimeArchive.py" "$AGENT_SRC/pairedRuntimeProfiles.json" "$AGENT_SRC/pairedRuntimeEnroll.js" \
  "$AGENT_SRC/reviewedComponentUpdates.js" "$AGENT_SRC/reviewedComponentProfiles.json" "$AGENT_SRC/reviewedComponentArchive.py" \
  "$AGENT_SRC/aneurismUpdateCompatibility.js" "$AGENT_SRC/projectZomboidStaging.js" "$AGENT_SRC/enshroudedStaging.js" "$AGENT_SRC/minecraftJavaQuery.js" "$AGENT_SRC/bedrockRuntime.js" "$AGENT_SRC/nativeConsoleQuery.js" "$AGENT_SRC/arkEvolvedStaging.js" "$AGENT_SRC/palworldStaging.js" "$AGENT_SRC/valheimReadiness.js" "$AGENT_SRC/satisfactoryReadiness.js" \
  "$AGENT_SRC/battlefield1943.js" "$AGENT_SRC/dedicatedRecipes.js" "$AGENT_SRC/arma3.js" "$AGENT_SRC/ut99.js" "$AGENT_SRC/openSpades.js" "$AGENT_SRC/frontier.js" "$AGENT_SRC/jediOutcast.js" "$AGENT_SRC/worldRooms.js" "$AGENT_SRC/roomRules.js" "$AGENT_SRC/roomRules.json" "$AGENT_SRC/communityBots.json" "$AGENT_SRC/minecraftRules.js" "$AGENT_SRC/managedRooms.js" "$AGENT_SRC/sourceRooms.js" "$AGENT_SRC/sourceRooms.json" "$AGENT_SRC/armaCwr.js" "$AGENT_SRC/armaCwrQuery.js" "$AGENT_SRC/barotraumaRuntime.js" "$AGENT_SRC/rimworldControl.js" "$AGENT_SRC/rimworldDifficulty.json" "$AGENT_SRC/anivControl.js" \
  "$AGENT_SRC/package.json" "$AGENT_DIR/"
install -d "$AGENT_DIR/tools" "$AGENT_DIR/tes3mp"
install -m 0644 "$AGENT_SRC/tes3mp/injectPlayboundAdmin.cjs" "$AGENT_SRC/tes3mp/playboundAdmin.lua" "$AGENT_DIR/tes3mp/"
install -m 0644 "$AGENT_SRC/tools/seven-days-observer.py" "$AGENT_SRC/tools/PlayBoundOccupancy.cs" "$AGENT_DIR/tools/"
install -m 0644 "$AGENT_SRC/tools/seven-days-config.py" "$AGENT_DIR/tools/seven-days-config.py"
mkdir -p "$AGENT_DIR/assets" "$AGENT_DIR/rimworld"
bash "$AGENT_SRC/installModdbResolver.sh"
cp -f "$AGENT_SRC/rimworld/PlayBoundBridge.cs" "$AGENT_DIR/rimworld/"
cp -f "$AGENT_SRC/assets/et-playbound.cfg" "$AGENT_DIR/assets/" 2>/dev/null || true
cp -f "$AGENT_SRC/assets/hurry-curry-player-limit.patch" "$AGENT_DIR/assets/" 2>/dev/null || true
chown -R playbound:playbound "$AGENT_DIR"
bash "$AGENT_SRC/install-update-scanner.sh"
bash "$AGENT_SRC/install-package-native.sh"
bash "$AGENT_SRC/tools/install-customer-resources.sh"
bash "$AGENT_SRC/tools/install-customer-identities.sh"
bash "$AGENT_SRC/tools/install-customer-runtime.sh"

# Battlefield 1942 is an archived DICE Linux dedicated distribution, not a
# SteamCMD app. The installer checks a pinned SHA-256 and never replaces a
# previously installed tree. The recipe remains unavailable if it fails.
echo "==> Battlefield 1942 dedicated"
if ! bash "$AGENT_SRC/tools/install-battlefield-1942.sh"; then
  echo "WARN: Battlefield 1942 server files unavailable; VPS test will show Files missing" >&2
fi

if [[ -z "$PUBLIC_IP" ]]; then
  PUBLIC_IP="$(curl -4 -fsS --max-time 8 https://ifconfig.me || true)"
fi
if [[ -z "$PUBLIC_IP" ]]; then
  PUBLIC_IP="$(curl -4 -fsS --max-time 8 https://api.ipify.org || true)"
fi

# You pick the secret (same value as Vercel GAME_HOST_SECRET).
# If unset and no env file exists yet, one is generated.
SECRET="${GAME_HOST_SECRET:-}"
if [[ -z "$SECRET" && -f "$ENV_FILE" ]]; then
  SECRET="$(grep -E '^GAME_HOST_SECRET=' "$ENV_FILE" | cut -d= -f2- || true)"
fi
if [[ -z "$SECRET" ]]; then
  SECRET="$(openssl rand -hex 32)"
fi

cat > "$ENV_FILE" <<EOF
GAME_HOST_SECRET=${SECRET}
GAME_HOST_PUBLIC_IP=${PUBLIC_IP}
GAME_HOST_PORT=8741
GAME_HOST_GAMES_DIR=${GAMES_DIR}
GAME_HOST_IDLE_MS=14400000
MIRROR_ARCHIVE_DIR=${MIRROR_ARCHIVE_DIR}
MIRROR_ARCHIVE_MAX_BYTES=$((20 * 1024 * 1024 * 1024))
HOME=${HOME_DIR}
EOF
chmod 640 "$ENV_FILE"
chown root:playbound "$ENV_FILE"
echo "==> wrote $ENV_FILE"

echo "==> OpenRA dedicated"
OPENRA_DIR="$GAMES_DIR/openra"
mkdir -p "$OPENRA_DIR"
if [[ ! -x "$OPENRA_DIR/OpenRA.Server" || ! -d "$OPENRA_DIR/mods/cnc" || ! -d "$OPENRA_DIR/mods/d2k" ]]; then
  API="https://api.github.com/repos/OpenRA/OpenRA/releases/latest"
  TAG="$(curl -fsSL "$API" | jq -r '.tag_name // "release-20250330"')"
  if [[ -z "$TAG" || "$TAG" == "null" ]]; then
    TAG="release-20250330"
  fi

  # Dune 2000 carries the extra D2k assembly needed by a combined install.
  for mod_img in "OpenRA-Dune-2000-x86_64.AppImage" "OpenRA-Red-Alert-x86_64.AppImage" "OpenRA-Tiberian-Dawn-x86_64.AppImage"; do
    URL="https://github.com/OpenRA/OpenRA/releases/download/${TAG}/${mod_img}"
    echo "Fetching $mod_img..."
    if curl -fL --retry 3 -o /tmp/openra.AppImage "$URL"; then
      chmod +x /tmp/openra.AppImage
      (cd /tmp && ./openra.AppImage --appimage-extract >/dev/null 2>&1)
      ROOT="/tmp/squashfs-root"
      if [[ -d "$ROOT/usr/lib/openra" ]]; then
        ROOT="$ROOT/usr/lib/openra"
      fi
      if [[ -x "$ROOT/OpenRA.Server" && ! -x "$OPENRA_DIR/OpenRA.Server" ]]; then
        cp -a "$ROOT/." "$OPENRA_DIR/"
      elif [[ -d "$ROOT/mods" ]]; then
        mkdir -p "$OPENRA_DIR/mods"
        cp -an "$ROOT/mods/." "$OPENRA_DIR/mods/"
      fi
      rm -rf /tmp/openra.AppImage /tmp/squashfs-root
    else
      echo "WARN: Failed to download $mod_img"
    fi
  done
fi
if [[ -x "$OPENRA_DIR/OpenRA.Server" ]]; then
  cat > "$OPENRA_DIR/run-server" <<'EOF'
#!/usr/bin/env bash
cd "$(dirname "$0")"
exec ./OpenRA.Server "$@"
EOF
  chmod +x "$OPENRA_DIR/run-server"
fi
if [[ -x "$OPENRA_DIR/OpenRA.Server" && ! -f "$OPENRA_DIR/OpenRA.Mods.D2k.dll" ]]; then
  echo "WARN: Existing OpenRA lacks its Dune 2000 assembly. Use the coordinated update queue; do not overwrite a running installation."
fi

echo "==> Mindustry dedicated"
MIN_DIR="$GAMES_DIR/mindustry"
mkdir -p "$MIN_DIR"
if [[ ! -f "$MIN_DIR/server-release.jar" ]]; then
  MIN_API="https://api.github.com/repos/Anuken/Mindustry/releases/latest"
  MIN_URL="$(curl -fsSL "$MIN_API" | jq -r '.assets[] | select(.name=="server-release.jar") | .browser_download_url' | head -n1)"
  if [[ -z "$MIN_URL" || "$MIN_URL" == "null" ]]; then
    MIN_URL="https://github.com/Anuken/Mindustry/releases/download/v146/server-release.jar"
  fi
  curl -fL --retry 3 -o "$MIN_DIR/server-release.jar" "$MIN_URL"
fi

echo "==> Freeciv dedicated (match PlayBound client ${FREECIV_VERSION:-3.2.5})"
if command -v docker >/dev/null 2>&1 && systemctl is-active --quiet docker; then
  python3 "$AGENT_SRC/installReviewedRust.py" || echo "  Reviewed Rust setup needs operator attention; existing games retained" >&2
fi
FREECIV_VERSION="${FREECIV_VERSION:-3.2.5}"
FREECIV_DIR="$GAMES_DIR/freeciv"
mkdir -p "$FREECIV_DIR"
if [[ ! -x "$FREECIV_DIR/run-server" ]]; then
  apt-get install -y --no-install-recommends \
    build-essential \
    meson ninja-build pkg-config \
    libcurl4-gnutls-dev libssl-dev libsqlite3-dev \
    libicu-dev libreadline-dev zlib1g-dev libxml2-dev
  FREECIV_TAR="/tmp/freeciv-${FREECIV_VERSION}.tar.xz"
  curl -fL --retry 3 -o "$FREECIV_TAR" \
    "https://files.freeciv.org/stable/freeciv-${FREECIV_VERSION}.tar.xz"
  FREECIV_SRC="/tmp/freeciv-build-${FREECIV_VERSION}"
  rm -rf "$FREECIV_SRC"
  mkdir -p "$FREECIV_SRC"
  tar -xJf "$FREECIV_TAR" -C "$FREECIV_SRC" --strip-components=1
  meson setup "$FREECIV_SRC/build" "$FREECIV_SRC" \
    --prefix="$FREECIV_DIR" \
    -Dclients=[] \
    -Dfcmp=[] \
    -Daudio=none \
    -Dtools=[] \
    -Dserver=enabled
  meson compile -C "$FREECIV_SRC/build"
  meson install -C "$FREECIV_SRC/build"
  rm -rf "$FREECIV_TAR" "$FREECIV_SRC"
  if [[ ! -x "$FREECIV_DIR/bin/freeciv-server" ]]; then
    echo "ERROR: Freeciv ${FREECIV_VERSION} server build did not produce bin/freeciv-server"
    exit 1
  fi
  echo "  installed Freeciv ${FREECIV_VERSION} server under $FREECIV_DIR"
fi
# Always refresh wrapper — meson installs libfreeciv.so under lib/, not on the default loader path.
if [[ -x "$FREECIV_DIR/bin/freeciv-server" ]]; then
  cat > "$FREECIV_DIR/run-server" <<'EOF'
#!/usr/bin/env bash
ROOT="$(cd "$(dirname "$0")" && pwd)"
for libdir in "$ROOT/lib/x86_64-linux-gnu" "$ROOT/lib"; do
  if [[ -d "$libdir" ]]; then
    export LD_LIBRARY_PATH="$libdir${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
    break
  fi
done
exec "$ROOT/bin/freeciv-server" "$@"
EOF
  chmod +x "$FREECIV_DIR/run-server"
fi

echo "==> YSoccer dedicated"
YSOCCER_DIR="$GAMES_DIR/ysoccer"
mkdir -p "$YSOCCER_DIR"
YSOCCER_JAR_URL="${YSOCCER_SERVER_JAR_URL:-https://github.com/RyShoe8/playbound/releases/download/ysoccer-online-latest/ysoccer-server.jar}"
if [[ -s "$YSOCCER_DIR/ysoccer-server.jar" ]]; then
  echo "  (keeping existing ysoccer-server.jar)"
elif curl -fL --retry 2 -o "$YSOCCER_DIR/ysoccer-server.jar" "$YSOCCER_JAR_URL"; then
  echo "  downloaded ysoccer-server.jar"
else
  rm -f "$YSOCCER_DIR/ysoccer-server.jar"
  echo "  release asset missing — building dedicated server from upstream source"
  apt-get install -y --no-install-recommends openjdk-21-jdk-headless 2>/dev/null \
    || apt-get install -y --no-install-recommends openjdk-17-jdk-headless
  YBUILD="/tmp/ysoccer-build-$$"
  rm -rf "$YBUILD"
  mkdir -p "$YBUILD"
  git clone --depth 1 https://git.code.sf.net/p/ysoccer/code "$YBUILD/upstream"
  PATCH_JS=""
  for cand in \
    "$SCRIPT_DIR/../../.github/scripts/patch-ysoccer.mjs" \
    "$SCRIPT_DIR/../../../.github/scripts/patch-ysoccer.mjs" \
    "/opt/playbound/.github/scripts/patch-ysoccer.mjs"; do
    if [[ -f "$cand" ]]; then PATCH_JS="$cand"; break; fi
  done
  if [[ -n "$PATCH_JS" ]]; then
    node "$PATCH_JS" "$YBUILD/upstream"
  else
    echo "  WARN: patch-ysoccer.mjs not found; building unpatched upstream server"
  fi
  (cd "$YBUILD/upstream/java" && ./gradlew --no-daemon server:jar)
  BUILT="$(find "$YBUILD/upstream/java/server/build/libs" -name '*.jar' ! -name '*-sources.jar' | head -n1)"
  if [[ -z "$BUILT" || ! -s "$BUILT" ]]; then
    echo "ERROR: YSoccer server jar build produced no artifact"
    rm -rf "$YBUILD"
    exit 1
  fi
  cp -f "$BUILT" "$YSOCCER_DIR/ysoccer-server.jar"
  rm -rf "$YBUILD"
  echo "  built ysoccer-server.jar from source"
fi

echo "==> Xonotic dedicated (large download; skip with SKIP_XONOTIC=1)"
XON_DIR="$GAMES_DIR/xonotic"
mkdir -p "$XON_DIR"
if [[ "${SKIP_XONOTIC:-0}" == "1" ]]; then
  echo "  SKIP_XONOTIC=1 — leaving xonotic untouched"
elif [[ "$WITH_HEAVY" -eq 1 || ! -x "$XON_DIR/xonotic-linux64-dedicated" ]]; then
  if [[ ! -x "$XON_DIR/xonotic-linux64-dedicated" ]]; then
    curl -fL --retry 3 --max-filesize 1238439495 -o /tmp/xonotic.zip "https://download.evil-ant-colony.org/xonotic/xonotic-0.8.6.zip"
    printf '%s  %s\n' "cb39879e96f19abb2877588c2d50c5d3e64dd68153bec3dd1bebedf4d765e506afa419c28381d7005aed664cb1a042571c132b5b319e4308cab67745d996c2a6" /tmp/xonotic.zip | sha512sum --check --status
    unzip -q /tmp/xonotic.zip -d /tmp/xonotic-extract
    cp -a /tmp/xonotic-extract/Xonotic/. "$XON_DIR/"
    rm -rf /tmp/xonotic.zip /tmp/xonotic-extract
  fi
fi

# Legacy flag still accepted for ops who used --with-heavy only for Xonotic.
if [[ "$WITH_HEAVY" -eq 1 ]]; then
  echo "==> --with-heavy: Xonotic handled above (Unvanquished still manual)"
fi

# ── TES3MP dedicated (Morrowind multiplayer) ─────────────────────────────
#
# The server-only tarball from the same 0.8.1 release the launcher installs to
# players, and pinned to the exact asset rather than "latest" for two reasons.
# TES3MP refuses a client whose protocol does not match, and this file carries
# the same build hashes as the client archive (68954091c5-6da3fdea59), so
# pinning is what guarantees they agree. And 0.8.1 has been the newest release
# since May 2022, with the only later tag being a VR respin that ships no
# server — "latest" would eventually resolve to something wrong on its own.
#
# 11 MB, no game assets: the server syncs state and never loads Morrowind's
# data files. The layout under TES3MP-server/ is what recipes.js already
# expects — tes3mp-server.x86_64 beside a server/ tree of Lua, and a stock
# tes3mp-server-default.cfg whose keys the per-room config mirrors.
echo "==> TES3MP dedicated (Morrowind multiplayer)"
TES3MP_DIR="$GAMES_DIR/morrowind"
TES3MP_URL="${TES3MP_SERVER_URL:-https://github.com/TES3MP/TES3MP/releases/download/tes3mp-0.8.1/tes3mp-server-GNU%2BLinux-x86_64-release-0.8.1-68954091c5-6da3fdea59.tar.gz}"
mkdir -p "$TES3MP_DIR"
if [[ ! -f "$TES3MP_DIR/tes3mp-server.x86_64" ]]; then
  TES3MP_TMP="$(mktemp -d)"
  if curl -fL --retry 3 "$TES3MP_URL" | tar -xz --strip-components=1 -C "$TES3MP_TMP"; then
    cp -a "$TES3MP_TMP/." "$TES3MP_DIR/"
    chmod +x "$TES3MP_DIR/tes3mp-server.x86_64" 2>/dev/null || true
  else
    echo "WARN: TES3MP server download or extraction failed" >&2
  fi
  rm -rf -- "$TES3MP_TMP"
fi
if [[ -f "$TES3MP_DIR/tes3mp-server.x86_64" ]]; then
  echo "  TES3MP server ready at $TES3MP_DIR/tes3mp-server.x86_64"
else
  echo "  WARN: TES3MP server missing — Morrowind parties cannot be hosted" >&2
fi

echo "==> Python 3.14 (private, for BombSquad)"
PY314_DIR="/opt/playbound-host/python314"
if [[ ! -x "$PY314_DIR/bin/python3" ]]; then
  mkdir -p "$PY314_DIR"
  curl -fsSL --retry 3 "https://github.com/astral-sh/python-build-standalone/releases/download/20260924/cpython-3.14.7%2B20260924-x86_64-unknown-linux-gnu-install_only.tar.gz" \
    | tar -xz --strip-components=1 -C "$PY314_DIR" \
    || echo "WARN: Python 3.14 download failed — BombSquad cannot start" >&2
fi

echo "==> Hypersomnia dedicated (headless AppImage)"
# hypersomnia.io is the project's site; the old hypersomnia.xyz domain now
# redirects to spam and must not be used.
HYPERSOMNIA_DIR="$GAMES_DIR/hypersomnia"
mkdir -p "$HYPERSOMNIA_DIR"
if [[ ! -x "$HYPERSOMNIA_DIR/Hypersomnia-Headless.AppImage" ]]; then
  curl -fsSL --retry 3 -o "$HYPERSOMNIA_DIR/Hypersomnia-Headless.AppImage" \
    https://hypersomnia.io/builds/latest/Hypersomnia-Headless.AppImage \
    && chmod 755 "$HYPERSOMNIA_DIR/Hypersomnia-Headless.AppImage" \
    || echo "WARN: Hypersomnia download failed" >&2
fi

echo "==> BombSquad dedicated"
BOMBSQUAD_DIR="$GAMES_DIR/bombsquad"
mkdir -p "$BOMBSQUAD_DIR"
if [[ ! -f "$BOMBSQUAD_DIR/bombsquad_server" ]]; then
  BOMBSQUAD_URL="$(curl -fsSL https://ballistica.net/downloads \
    | grep -oE 'https://files\.ballistica\.net/bombsquad/builds/BombSquad_Server_Linux_x86_64_[^"<]+\.tar\.gz' \
    | head -n1 || true)"
  if [[ -z "$BOMBSQUAD_URL" ]]; then
    echo "WARN: could not resolve the current BombSquad server build" >&2
  else
    BOMBSQUAD_TMP="$(mktemp -d)"
    if curl -fL --retry 3 "$BOMBSQUAD_URL" | tar -xz --strip-components=1 -C "$BOMBSQUAD_TMP"; then
      cp -a "$BOMBSQUAD_TMP/." "$BOMBSQUAD_DIR/"
      # Keep publisher controller bytes; run-server explicitly selects Python 3.14.
      chmod +x "$BOMBSQUAD_DIR/bombsquad_server"
    else
      echo "WARN: BombSquad server download or extraction failed" >&2
    fi
    rm -rf -- "$BOMBSQUAD_TMP"
  fi
fi
if [[ -f "$BOMBSQUAD_DIR/bombsquad_server" ]]; then
  cat > "$BOMBSQUAD_DIR/run-server" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
BASE="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:?port required}"
PARTY_NAME="${2:-PlayBound Party}"
MAX_PLAYERS="${3:-8}"
ROOM="$(printf '%s' "${4:-room}" | tr -cd 'A-Za-z0-9_-')"
[[ "$PORT" =~ ^[0-9]+$ ]] || { echo "invalid BombSquad port" >&2; exit 2; }
[[ "$MAX_PLAYERS" =~ ^[0-9]+$ ]] || MAX_PLAYERS=8
(( MAX_PLAYERS < 1 )) && MAX_PLAYERS=1
(( MAX_PLAYERS > 8 )) && MAX_PLAYERS=8
STATE_DIR="$BASE/state/${ROOM:-room}"
mkdir -p "$STATE_DIR/root"
CONFIG="$STATE_DIR/config.json"
jq -n \
  --arg party_name "$PARTY_NAME" \
  --argjson port "$PORT" \
  --argjson max_players "$MAX_PLAYERS" \
  '{party_name:$party_name,party_is_public:false,port:$port,max_party_size:($max_players+1),session_max_players_override:$max_players,session_type:"teams",show_tutorial:false}' \
  > "$CONFIG"
cd "$BASE"
# Ballistica 1.8 links libpython3.14 and uses 3.14 deferred annotations;
# the distro python3 (3.12 on the VPS) fails with NameError: Self.
export LD_LIBRARY_PATH=/opt/playbound-host/python314/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}
CONTROLLER="$BASE/bombsquad_server"
if [[ -d "$BASE/runtime" ]]; then CONTROLLER="$BASE/runtime/bombsquad_server"; fi
exec /opt/playbound-host/python314/bin/python3 -OB "$CONTROLLER" \
  --config "$CONFIG" --root "$STATE_DIR/root" --noninteractive
EOF
  chmod +x "$BOMBSQUAD_DIR/run-server"
fi
# Patch Ballistica 1.8.0a116 upstream bug where typing.Any was imported only under TYPE_CHECKING
if [[ -f "$BOMBSQUAD_DIR/dist/ba_data/python/efro/dataclassio/_base.py" ]]; then
  sed -i 's/from typing import TYPE_CHECKING, get_args/from typing import TYPE_CHECKING, Any, get_args/' "$BOMBSQUAD_DIR/dist/ba_data/python/efro/dataclassio/_base.py"
fi
for paired in bombsquad veloren; do
  if [[ -d "$GAMES_DIR/$paired" ]]; then
    runuser -u playbound -- env GAME_HOST_GAMES_DIR="$GAMES_DIR" node "$AGENT_DIR/pairedRuntimeEnroll.js" "$paired" || \
      echo "  $paired runtime enrollment needs review; existing data retained" >&2
  fi
done

echo "==> Wolfenstein: Enemy Territory (ET: Legacy dedicated)"
ET_DIR="$GAMES_DIR/wolfenstein-enemy-territory"
mkdir -p "$ET_DIR"
# Linux x86_64 archive from https://www.etlegacy.com/download (file id may bump on new releases).
ET_URL="${ET_LEGACY_LINUX_URL:-https://www.etlegacy.com/download/file/728}"
if [[ ! -x "$ET_DIR/etlded" && ! -x "$ET_DIR/etlded.x86_64" ]]; then
  curl -fL --retry 3 -o /tmp/etlegacy-linux.tar.gz "$ET_URL" || \
    curl -fL --retry 3 -o /tmp/etlegacy-linux.zip "$ET_URL"
  mkdir -p /tmp/etlegacy-extract
  if [[ -f /tmp/etlegacy-linux.tar.gz ]]; then
    # Archive may be tar.gz or a zip mislabeled by Content-Disposition.
    if tar -tzf /tmp/etlegacy-linux.tar.gz &>/dev/null; then
      tar -xzf /tmp/etlegacy-linux.tar.gz -C /tmp/etlegacy-extract
    else
      unzip -q /tmp/etlegacy-linux.tar.gz -d /tmp/etlegacy-extract
    fi
    rm -f /tmp/etlegacy-linux.tar.gz
  else
    unzip -q /tmp/etlegacy-linux.zip -d /tmp/etlegacy-extract
    rm -f /tmp/etlegacy-linux.zip
  fi
  # Flatten a single top-level folder if present.
  if [[ "$(find /tmp/etlegacy-extract -mindepth 1 -maxdepth 1 | wc -l)" -eq 1 ]]; then
    INNER="$(find /tmp/etlegacy-extract -mindepth 1 -maxdepth 1 -type d | head -n1)"
    if [[ -n "$INNER" ]]; then
      cp -a "$INNER"/. "$ET_DIR/"
    else
      cp -a /tmp/etlegacy-extract/. "$ET_DIR/"
    fi
  else
    cp -a /tmp/etlegacy-extract/. "$ET_DIR/"
  fi
  rm -rf /tmp/etlegacy-extract
  # Prefer a stable name the recipe looks for first.
  if [[ ! -x "$ET_DIR/etlded" ]]; then
    for cand in etlded.x86_64 etl.x86_64.ded; do
      if [[ -x "$ET_DIR/$cand" ]]; then
        ln -sfn "$cand" "$ET_DIR/etlded"
        break
      fi
    done
  fi
  chmod +x "$ET_DIR"/etlded* "$ET_DIR"/etl* 2>/dev/null || true
fi
# Official 2.60b etmain assets — required pak0.pk3; overlay when missing, not when etmain merely non-empty.
ET_OVERLAY_URL="${ET_LEGACY_OVERLAY_URL:-https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher-packages/games/wolfenstein-enemy-territory/ET-260b-Base-Data.zip}"
if [[ ! -f "$ET_DIR/etmain/pak0.pk3" ]]; then
  curl -fL --retry 3 -o /tmp/et-base.zip "$ET_OVERLAY_URL"
  mkdir -p "$ET_DIR/etmain"
  unzip -qo /tmp/et-base.zip -d /tmp/et-base-extract
  if [[ -d /tmp/et-base-extract/etmain ]]; then
    cp -a /tmp/et-base-extract/etmain/. "$ET_DIR/etmain/"
  else
    cp -a /tmp/et-base-extract/. "$ET_DIR/etmain/"
  fi
  rm -rf /tmp/et-base.zip /tmp/et-base-extract
fi
# Move loose paks into etmain and copy server cfg beside etlded.
for pak in pak0.pk3 pak1.pk3 pak2.pk3; do
  if [[ -f "$ET_DIR/$pak" && ! -f "$ET_DIR/etmain/$pak" ]]; then
    mv -f "$ET_DIR/$pak" "$ET_DIR/etmain/$pak"
  fi
done
if [[ -f "$AGENT_SRC/assets/et-playbound.cfg" ]]; then
  cp -f "$AGENT_SRC/assets/et-playbound.cfg" "$ET_DIR/et-playbound.cfg"
fi
mkdir -p "$HOME_DIR/et"
chown playbound:playbound "$HOME_DIR/et"
chmod 755 "$HOME_DIR/et"

echo "==> OpenTTD OpenGFX (required for -D dedicated server)"
OTT_BASESET="$HOME_DIR/.openttd/baseset"
mkdir -p "$OTT_BASESET" "$HOME_DIR/logs" "$HOME_DIR/luanti-worlds"
if ! compgen -G "$OTT_BASESET/*.grf" >/dev/null; then
  if apt-cache show openttd-opengfx >/dev/null 2>&1; then
    apt-get install -y --no-install-recommends openttd-opengfx || true
    if compgen -G "/usr/share/games/openttd/baseset/*.grf" >/dev/null; then
      cp -a /usr/share/games/openttd/baseset/. "$OTT_BASESET/"
    fi
  fi
fi
if ! compgen -G "$OTT_BASESET/*.grf" >/dev/null; then
  apt-get install -y --no-install-recommends unzip || true
  OPENGFX_ZIP="/tmp/opengfx-all.zip"
  curl -fL --retry 3 -o "$OPENGFX_ZIP" \
    "https://cdn.openttd.org/opengfx-releases/7.1/opengfx-7.1-all.zip"
  rm -rf /tmp/opengfx-extract
  mkdir -p /tmp/opengfx-extract
  unzip -qo "$OPENGFX_ZIP" -d /tmp/opengfx-extract
  tar -xf /tmp/opengfx-extract/opengfx-"*"/*.tar -C "$OTT_BASESET" 2>/dev/null || \
    tar -xf /tmp/opengfx-extract/*.tar -C "$OTT_BASESET" 2>/dev/null || true
  rm -rf "$OPENGFX_ZIP" /tmp/opengfx-extract
fi
chown -R playbound:playbound "$HOME_DIR/.openttd" "$HOME_DIR/logs" "$HOME_DIR/luanti-worlds"

echo "==> Warzone 2100 (AppArmor bwrap profile for Ubuntu 24.04+)"
if [[ ! -f /etc/apparmor.d/bwrap ]]; then
  cat > /etc/apparmor.d/bwrap <<'BWRAP'
abi <abi/4.0>,
include <tunables/global>

profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
  include if exists <local/bwrap>
}
BWRAP
  systemctl reload apparmor 2>/dev/null || true
fi

# The server has to be the same build as the client, or nobody can join.
#
# Warzone refuses a client whose netcode version differs from the host's, and
# says so as "Your game version does not match the host" — with no version
# printed on either side, so it reads as a broken server rather than a version
# skew. Ubuntu ships 4.3.x; the launcher installs whatever the latest GitHub
# release is (4.7 at the time of writing), so the apt package could never host
# for a PlayBound player.
#
# So the upstream .deb from that same release is installed over it, which keeps
# the two tracking each other: the launcher's recipe and this both resolve
# Warzone2100/warzone2100 releases/latest.
echo "==> Warzone 2100 (upstream build — apt's is too old to host for our clients)"
WZ_DEB_URL="$(curl -fsSL https://api.github.com/repos/Warzone2100/warzone2100/releases/latest   | grep -oE 'https://[^"]+warzone2100_ubuntu24\.04_amd64\.deb' | head -n1 || true)"
if [[ -z "$WZ_DEB_URL" ]]; then
  echo "  WARN: could not resolve the current Warzone release — keeping whatever is installed" >&2
else
  WZ_UPSTREAM_VER="$(basename "$(dirname "$WZ_DEB_URL")")"
  WZ_HAVE_VER="$(dpkg-query -W -f='${Version}' warzone2100 2>/dev/null || true)"
  # Compared loosely on purpose: the tag is "4.7.0" and the package version
  # carries a suffix, so a substring match is what says "already this release".
  if [[ -n "$WZ_HAVE_VER" && "$WZ_HAVE_VER" == *"${WZ_UPSTREAM_VER#v}"* ]]; then
    echo "  Warzone $WZ_HAVE_VER already matches upstream $WZ_UPSTREAM_VER"
  else
    curl -fL --retry 3 -o /tmp/warzone2100-upstream.deb "$WZ_DEB_URL"
    # Ubuntu splits the game into warzone2100 + warzone2100-data; the upstream
    # package carries its own data, so dpkg refuses to unpack over files the
    # split-out package owns:
    #
    #   trying to overwrite '/usr/share/doc/warzone2100/ScriptingManual.htm',
    #   which is also in package warzone2100-data
    #
    # Removing that package first is what lets the install proceed — apt
    # already reports it as no longer required once the upstream build is the
    # one being installed. It takes warzone2100 with it, which is the point.
    if dpkg-query -W -f='${Status}' warzone2100-data 2>/dev/null | grep -q "install ok installed"; then
      echo "  removing the distro's warzone2100-data so the upstream build can own its files"
      apt-get remove -y warzone2100-data || true
    fi
    # apt install, not dpkg -i: the upstream package pulls dependencies the
    # apt one did not, and dpkg would leave it half-configured.
    if apt-get install -y --allow-downgrades /tmp/warzone2100-upstream.deb; then
      echo "  Warzone now: $(dpkg-query -W -f='${Version}' warzone2100 2>/dev/null || echo unknown) (upstream $WZ_UPSTREAM_VER)"
    else
      # Leaving the box with no Warzone at all would be worse than leaving it
      # with one that cannot host: put the distro build back.
      echo "  WARN: upstream Warzone package would not install — restoring the distro build; hosting will fail on version mismatch" >&2
      apt-get install -y --no-install-recommends warzone2100 || true
    fi
    rm -f /tmp/warzone2100-upstream.deb
  fi
fi

echo "==> Warzone 2100 (run-server wrapper — skip apt bwrap, no /dev/dri on VPS)"
WZ_DIR="$GAMES_DIR/warzone-2100"
mkdir -p "$WZ_DIR"
WZ_REAL=""
for cand in /usr/games/warzone2100.real \
            /usr/lib/warzone2100/warzone2100.real \
            /usr/lib/x86_64-linux-gnu/warzone2100/warzone2100.real; do
  if [[ -x "$cand" ]]; then
    WZ_REAL="$cand"
    break
  fi
done
if [[ -z "$WZ_REAL" ]]; then
  # Only Ubuntu's package has a .real — it wraps the game in a bwrap launcher
  # script and puts the actual binary beside it under that name. The upstream
  # package installs a plain executable with no wrapper, so there is nothing to
  # step around and the binary itself is the right target. A wrapper script is
  # told apart from the real thing by looking for bwrap inside it.
  for cand in /usr/bin/warzone2100 /usr/games/warzone2100 /usr/local/bin/warzone2100; do
    if [[ -x "$cand" ]] && ! grep -qs bwrap "$cand"; then
      WZ_REAL="$cand"
      break
    fi
  done
fi
if [[ -n "$WZ_REAL" ]]; then
  cat > "$WZ_DIR/run-server" <<EOF
#!/usr/bin/env bash
exec "$WZ_REAL" "\$@"
EOF
  chmod +x "$WZ_DIR/run-server"
  echo "  Warzone run-server -> $WZ_REAL"
else
  echo "  WARN: no runnable warzone2100 binary found — dedicated hosting will fail on this box"
fi

echo "==> Warzone 2100 autohost config"
if [[ -n "$WZ_REAL" ]]; then
  chown playbound:playbound "$WZ_DIR"
  runuser -u playbound -- env GAME_HOST_GAMES_DIR="$GAMES_DIR" node "$AGENT_DIR/pairedRuntimeEnroll.js" warzone-2100 || \
    echo "  Warzone runtime needs package review; existing installation and data retained" >&2
fi
WZ_CONFIG="$HOME_DIR/warzone"
mkdir -p "$WZ_CONFIG/autohost"
cat > "$WZ_CONFIG/config" <<'EOF'
masterserver_name=nomasterserverplease
UPnP=0
EOF
cat > "$WZ_CONFIG/autohost/playbound-default.json" <<'EOF'
{
  "locked": {
    "alliances": true,
    "scavengers": true,
    "bases": true
  },
  "challenge": {
    "map": "Sk-Mountain",
    "maxPlayers": 8,
    "scavengers": 0,
    "alliances": 0,
    "powerLevel": 1,
    "bases": 2,
    "name": "PlayBound Warzone",
    "techLevel": 1,
    "spectatorHost": true,
    "openSpectatorSlots": 4,
    "blindMode": "none"
  }
}
EOF
chown -R playbound:playbound "$WZ_CONFIG"

systemctl disable --now bzflag-server 2>/dev/null || true
systemctl mask bzflag-server 2>/dev/null || true
pkill -x bzfs 2>/dev/null || true

echo "==> TripleA headless (requires Java 25+)"
TRIPLEA_JAVA_DIR="$INSTALL_ROOT/jre/temurin-25"
if [[ ! -x "$TRIPLEA_JAVA_DIR/bin/java" ]]; then
  mkdir -p "$INSTALL_ROOT/jre"
  curl -fL --retry 3 -o /tmp/temurin25-jre.tar.gz \
    "https://api.adoptium.net/v3/binary/latest/25/ga/linux/x64/jre/hotspot/normal/eclipse"
  rm -rf /tmp/temurin25-jre-extract
  mkdir -p /tmp/temurin25-jre-extract
  tar -xzf /tmp/temurin25-jre.tar.gz -C /tmp/temurin25-jre-extract
  rm -rf "$TRIPLEA_JAVA_DIR"
  mv /tmp/temurin25-jre-extract/* "$TRIPLEA_JAVA_DIR"
  rm -rf /tmp/temurin25-jre.tar.gz /tmp/temurin25-jre-extract
  echo "  installed Temurin 25 JRE under $TRIPLEA_JAVA_DIR"
fi

TRIPLEA_DIR="$GAMES_DIR/triplea"
mkdir -p "$TRIPLEA_DIR"
HEADLESS_JAR="$(find "$TRIPLEA_DIR" -maxdepth 3 -name '*.jar' ! -name '*-sources.jar' | head -n1)"
if [[ -z "$HEADLESS_JAR" ]]; then
  TRIPLEA_API="https://api.github.com/repos/triplea-game/triplea/releases/latest"
  TRIPLEA_ZIP_URL="$(curl -fsSL "$TRIPLEA_API" | jq -r '.assets[] | select(.name == "game-headless.zip") | .browser_download_url' | head -n1)"
  if [[ -n "$TRIPLEA_ZIP_URL" && "$TRIPLEA_ZIP_URL" != "null" ]]; then
    curl -fL --retry 3 -o /tmp/triplea-headless.zip "$TRIPLEA_ZIP_URL"
    rm -rf /tmp/triplea-headless-extract
    mkdir -p /tmp/triplea-headless-extract
    unzip -qo /tmp/triplea-headless.zip -d /tmp/triplea-headless-extract
    cp -a /tmp/triplea-headless-extract/* "$TRIPLEA_DIR/"
    rm -rf /tmp/triplea-headless.zip /tmp/triplea-headless-extract
  fi
  HEADLESS_JAR="$(find "$TRIPLEA_DIR" -maxdepth 3 -name '*.jar' ! -name '*-sources.jar' | head -n1)"
fi
if [[ -n "$HEADLESS_JAR" && -x "$TRIPLEA_JAVA_DIR/bin/java" ]]; then
  cat > "$TRIPLEA_DIR/run-server" <<EOF
#!/usr/bin/env bash
ROOT="\$(cd "\$(dirname "\$0")" && pwd)"
JAR="\$(find "\$ROOT" -maxdepth 3 -name '*.jar' ! -name '*-sources.jar' | head -n1)"
PORT="\${1:?port required}"
MAPS="\$ROOT/downloadedMaps"
mkdir -p "\$MAPS"
export BOT_COMMENT=automated_host
export BOT_NAME="Bot_PB_\$PORT"
export BOT_PORT="\$PORT"
export BOT_LOBBY_URI=https://prod.triplea-game.org
export MAPS_FOLDER="\$MAPS"
exec "${TRIPLEA_JAVA_DIR}/bin/java" -server -Xmx512M -Djava.awt.headless=true -jar "\$JAR" \\
  -Ptriplea.server=true \\
  -Ptriplea.server.password=
EOF
  chmod +x "$TRIPLEA_DIR/run-server"
  echo "  TripleA headless ready under $TRIPLEA_DIR"
elif [[ -z "$HEADLESS_JAR" ]]; then
  echo "  WARN: TripleA headless jar not found — party hosting unavailable until installed"
elif [[ ! -x "$TRIPLEA_JAVA_DIR/bin/java" ]]; then
  echo "  WARN: Temurin 25 JRE missing — TripleA headless cannot start"
fi

chown -R playbound:playbound "$GAMES_DIR" "$INSTALL_ROOT/jre"

echo "==> OpenMOHAA dedicated binary"
OPENMOHAA_DIR="$GAMES_DIR/openmohaa"
OPENMOHAA_VERSION="${OPENMOHAA_VERSION:-v0.82.1}"
mkdir -p "$OPENMOHAA_DIR"
if [[ ! -x "$OPENMOHAA_DIR/omohaaded" ]]; then
  OPENMOHAA_ZIP="/tmp/openmohaa-${OPENMOHAA_VERSION}.zip"
  curl -fL --retry 3 -o "$OPENMOHAA_ZIP" \
    "https://github.com/openmoh/openmohaa/releases/download/${OPENMOHAA_VERSION}/openmohaa-${OPENMOHAA_VERSION}-linux-amd64.zip"
  unzip -qo "$OPENMOHAA_ZIP" -d "$OPENMOHAA_DIR"
  rm -f "$OPENMOHAA_ZIP"
fi
if [[ ! -f "$OPENMOHAA_DIR/main/Pak0.pk3" ]]; then
  echo "  WARN: OpenMOHAA needs licensed main/Pak*.pk3 assets copied into $OPENMOHAA_DIR"
fi

chown -R playbound:playbound "$OPENMOHAA_DIR"

echo "==> Freedoom (Zandronum 3.2.1 dedicated + Freedoom IWADs)"
FREEDOOM_DIR="$GAMES_DIR/freedoom"
mkdir -p "$FREEDOOM_DIR"
ZAN_VERSION="3.2.1"
ZAN_VER_FILE="$FREEDOOM_DIR/.zandronum-version"
if [[ ! -x "$FREEDOOM_DIR/zandronum-server" || "$(<"$ZAN_VER_FILE" 2>/dev/null)" != "$ZAN_VERSION" ]]; then
  ZAN_URL="${ZANDRONUM_LINUX_URL:-https://zandronum.com/downloads/zandronum${ZAN_VERSION}-linux-x86_64.tar.bz2}"
  echo "Fetching Zandronum ${ZAN_VERSION} dedicated server..."
  if curl -fL --retry 3 -o /tmp/zandronum.tar.bz2 "$ZAN_URL"; then
    tar -xf /tmp/zandronum.tar.bz2 -C "$FREEDOOM_DIR" || true
    chmod +x "$FREEDOOM_DIR/zandronum-server" 2>/dev/null || true
    echo "$ZAN_VERSION" > "$ZAN_VER_FILE"
    rm -f /tmp/zandronum.tar.bz2
  fi
fi

if [[ ! -f "$FREEDOOM_DIR/freedoom2.wad" && -f "/usr/share/games/doom/freedoom2.wad" ]]; then
  cp -f /usr/share/games/doom/*.wad "$FREEDOOM_DIR/" 2>/dev/null || true
fi

if [[ ! -f "$FREEDOOM_DIR/freedoom2.wad" ]]; then
  FREE_URL="${FREEDOOM_IWADS_URL:-https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip}"
  echo "Fetching Freedoom IWADs..."
  if curl -fL --retry 3 -o /tmp/freedoom.zip "$FREE_URL"; then
    rm -rf /tmp/freedoom-extract
    mkdir -p /tmp/freedoom-extract
    unzip -qo /tmp/freedoom.zip -d /tmp/freedoom-extract
    find /tmp/freedoom-extract -name "*.wad" -exec cp -f {} "$FREEDOOM_DIR/" \;
    rm -rf /tmp/freedoom.zip /tmp/freedoom-extract
  fi
fi
chown -R playbound:playbound "$FREEDOOM_DIR"

echo "==> Hurry Curry dedicated server"
HC_DIR="$GAMES_DIR/hurry-curry"
mkdir -p "$HC_DIR"

HC_NEEDS_BUILD=1
if [[ -x "$HC_DIR/hurrycurry-server" ]]; then
  if "$HC_DIR/hurrycurry-server" --help 2>/dev/null | grep -q -- '--max-players'; then
    HC_NEEDS_BUILD=0
  else
    echo "  existing hurrycurry-server binary is incompatible with host glibc"
  fi
fi

if [[ "$HC_NEEDS_BUILD" -eq 1 ]]; then
  echo "Building Hurry Curry server for Ubuntu host..."
  if command -v docker >/dev/null 2>&1 && systemctl is-active --quiet docker; then
    docker run --rm -v "$HC_DIR:/out" -v "$SCRIPT_DIR/assets/hurry-curry-player-limit.patch:/playbound.patch:ro" rust:1-bookworm sh -c "
      git clone --depth 1 https://codeberg.org/hurrycurry/hurrycurry /build &&
      cd /build &&
      git apply /playbound.patch &&
      cargo build --release --bin hurrycurry-server &&
      cp target/release/hurrycurry-server /out/hurrycurry-server &&
      chmod 755 /out/hurrycurry-server
    " || true
  fi

  if [[ ! -x "$HC_DIR/hurrycurry-server" ]] || ! "$HC_DIR/hurrycurry-server" --help 2>/dev/null | grep -q -- '--max-players'; then
    if ! command -v cargo >/dev/null 2>&1; then
      apt-get install -y --no-install-recommends cargo rustc libssl-dev pkg-config || true
    fi
    TMP_BUILD="/tmp/hurrycurry-build-$$"
    rm -rf "$TMP_BUILD"
    if git clone --depth 1 https://codeberg.org/hurrycurry/hurrycurry "$TMP_BUILD"; then
      (cd "$TMP_BUILD" && git apply "$SCRIPT_DIR/assets/hurry-curry-player-limit.patch" && cargo build --release --bin hurrycurry-server) || true
      if [[ -x "$TMP_BUILD/target/release/hurrycurry-server" ]]; then
        cp -f "$TMP_BUILD/target/release/hurrycurry-server" "$HC_DIR/hurrycurry-server"
        chmod 755 "$HC_DIR/hurrycurry-server"
      fi
    fi
    rm -rf "$TMP_BUILD"
  fi
fi

if [[ ! -d "$HC_DIR/data" ]]; then
  echo "Fetching Hurry Curry game data..."
  if curl -fL --retry 3 -o /tmp/hc-data.zip "https://hurrycurry-download.metamuffin.org/data.zip"; then
    unzip -qo /tmp/hc-data.zip -d "$HC_DIR" || true
    rm -f /tmp/hc-data.zip
  fi
fi
chown -R playbound:playbound "$HC_DIR"

echo "==> firewall"
ufw allow OpenSSH || true
ufw allow 8741/tcp comment "playbound-game-host" || true

# Leases are restricted to active rooms. Do not pre-open recipe ranges.
bash "$AGENT_SRC/network/install.sh"
ufw allow 3478/udp comment "coturn-stun" || true
ufw allow 3478/tcp comment "coturn-turn" || true
ufw allow 49152:50152/udp comment "coturn-relay" || true
ufw --force enable || true

echo "==> coturn STUN/TURN configuration"
# Ubuntu's package fails if TLS ports are enabled without certs, or if the
# turnserver user cannot write the log file. Use syslog + plain 3478 only.
EXTERNAL_IP_LINE=""
if [[ -n "${PUBLIC_IP:-}" ]]; then
  EXTERNAL_IP_LINE="external-ip=${PUBLIC_IP}"
fi
cat > /etc/turnserver.conf <<EOF
listening-port=3478
listening-ip=0.0.0.0
relay-ip=0.0.0.0
${EXTERNAL_IP_LINE}
min-port=49152
max-port=50152
fingerprint
lt-cred-mech
user=playbound_guest:guest_session_token
realm=playbound.club
total-quota=100
no-cli
no-tls
no-dtls
no-multicast-peers
syslog
simple-log
EOF

mkdir -p /etc/systemd/system/coturn.service.d
cat <<'EOF' > /etc/systemd/system/coturn.service.d/override.conf
[Service]
MemoryMax=512M
MemoryHigh=400M
CPUQuota=100%
EOF

# Package enable flag — sed is not enough when the line is commented differently.
if [[ -f /etc/default/coturn ]]; then
  if grep -q '^TURNSERVER_ENABLED=' /etc/default/coturn; then
    sed -i 's/^TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn
  else
    echo 'TURNSERVER_ENABLED=1' >> /etc/default/coturn
  fi
else
  echo 'TURNSERVER_ENABLED=1' > /etc/default/coturn
fi

echo "==> systemd"
cp -f "$AGENT_SRC/playbound-game-host.service" /etc/systemd/system/playbound-game-host.service
# Optional operator-only startup credential. Paid rooms use per-customer tokens.
if [ -f /etc/playbound-spacemen.env ] && [ ! -L /etc/playbound-spacemen.env ] && [ "$(stat -c '%u:%a' /etc/playbound-spacemen.env)" = "0:600" ]; then
  install -d -m 0755 /etc/systemd/system/playbound-game-host.service.d
  cat > /etc/systemd/system/playbound-game-host.service.d/spacemen-test.conf <<'PB_SPACEMEN'
[Service]
LoadCredential=spacemen-test.env:/etc/playbound-spacemen.env
PB_SPACEMEN
fi
cp -f "$AGENT_SRC/playbound-community-hosting.service" /etc/systemd/system/playbound-community-hosting.service
cp -f "$AGENT_SRC/playbound-community-hosting.timer" /etc/systemd/system/playbound-community-hosting.timer
systemctl daemon-reload
systemctl enable --now playbound-community-hosting.timer

# Free :3478 — a leftover turnserver from a prior config probe (or a failed
# unit) will make systemd start fail with errno=98 (EADDRINUSE).
systemctl stop coturn 2>/dev/null || true
pkill -x turnserver 2>/dev/null || true
sleep 1
if ss -ulnp 2>/dev/null | grep -q ':3478'; then
  echo "  WARN: something still listening on UDP 3478:"
  ss -ulnp | grep ':3478' || true
  fuser -k 3478/udp 2>/dev/null || true
  fuser -k 3478/tcp 2>/dev/null || true
  sleep 1
fi

# Config sanity check without leaving a process behind.
if timeout 2s turnserver -c /etc/turnserver.conf --log-file=stdout -n >/tmp/coturn-check.log 2>&1; then
  echo "  coturn config OK"
else
  # timeout exits 124 on success-path (still running when killed) — that is fine.
  code=$?
  if [[ "$code" -eq 124 ]]; then
    echo "  coturn config OK"
  else
    echo "  WARN: coturn config check exited $code:"
    head -n 40 /tmp/coturn-check.log || true
  fi
fi
pkill -x turnserver 2>/dev/null || true

systemctl reset-failed coturn 2>/dev/null || true
if ! systemctl enable coturn; then
  echo "  WARN: could not enable coturn"
fi
if ! systemctl restart coturn; then
  echo "  WARN: coturn failed to start — party WebRTC TURN may be degraded."
  journalctl -u coturn -n 40 --no-pager || true
  ss -ulnp | grep ':3478' || true
else
  systemctl --no-pager --full status coturn | head -n 15 || true
fi

systemctl enable playbound-game-host
systemctl restart playbound-game-host

sleep 1
systemctl --no-pager --full status playbound-game-host || true

echo
echo "========================================"
echo "Game host is installed."
echo
echo "Public IP:  ${PUBLIC_IP:-unknown}"
echo "Agent URL:  http://${PUBLIC_IP:-YOUR_IP}:8741"
echo "Secret:     (in $ENV_FILE as GAME_HOST_SECRET)"
echo
echo "Set these on Vercel (Production):"
echo "  GAME_HOST_URL=http://${PUBLIC_IP:-YOUR_IP}:8741"
echo "  GAME_HOST_SECRET=<same value as GAME_HOST_SECRET in $ENV_FILE>"
echo "  GAME_HOST_PUBLIC_IP=${PUBLIC_IP:-YOUR_IP}"
echo
echo "Also open the same ports in the Contabo firewall/panel if it has one."
echo "Health check:  curl http://${PUBLIC_IP:-127.0.0.1}:8741/health"
echo "========================================"
