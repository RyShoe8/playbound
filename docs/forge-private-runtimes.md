# Qualifying preinstalled games on Forge and Orbit

The Ubuntu installer covers 45 standard configurations plus Battlefield 1943 Reborn and Quake II Original with owner-supplied files. 34 additional profiles require a prepared host. Together with ET: Legacy, Freedoom with Zandronum, BombSquad and Quake II Original, these 38 profiles support the local runtime in `platform/game-host`. Private profiles are available only on a prepared Ubuntu x64 host with the matching game package, after local qualification and operator approval. Standard Orbit provisioning does not fetch licensed games, install Steam depots or run the qualification service. Windows uses its own native catalog.

Use a dedicated test machine with a paired Ubuntu connector. Keep it separate from a live Arena installation and its data. These steps start real game processes. Qualification uses the same stable room identity as later starts. Use fresh data and a test network that blocks unsolicited access. Some games contact their own account services.

## Inventory and staging

Run these commands from the repository root. Omit `--staged /path/to/staging` to generate a checklist before collecting any files. Use the staging directory column for folder names. These can differ from the game and edition IDs.

```sh
python3 -B platform/game-host/tools/pack-forge-runtime.py ./forge-runtime
python3 -B platform/game-host/tools/pack-forge-runtime.py --bundle ./PlayBound-private-host-setup.tar.gz
node launcher/scripts/hosting-coverage.mjs --staged /path/to/staging > coverage.csv
```

The first command needs a new destination. The directory contains the private controller and service units. Keep the package private. It excludes games, secrets, player data, qualification evidence and privileged system helpers. The controller uses the existing customer runtime layout. Before testing, provision the dedicated engine, assets, platform libraries, isolated customer identities, resource helpers, bind policy and any required credentials following the [dedicated hosting checklist](dedicated-server-game-checklist.md). Preserve restrictions for each title, including Steam accounts, version matching, licenses and sealed server tokens. A file check cannot establish game compatibility.

### Inspect files on a prepared machine

From the private bundle's agent directory, run the checker as the staging account. The first command reports all 38 optional recipes. The second checks only the selected game IDs.

```sh
node tools/inspect-forge-staging.mjs /path/to/staging
node tools/inspect-forge-staging.mjs /path/to/staging core-keeper quake-ii-enhanced:original
```

The JSON field `checked` describes the file check named in `status`. Exit code 0 means all selected checks passed, 1 means at least one needs attention and 2 indicates invalid input. No game processes start and no approval records change.

* For 18 reviewed Steam targets, the report checks the app ID, completed public build, nonempty required files and executable permissions.
* For 11 other managed packages, it checks the reviewed component, JAR checksum, native files or local verification record as indicated. Paired runtime records are tied to the local installation. A copied record can require fresh verification.
* For 8 manual packages, the report checks the first available engine path in launch order. Windows images must be readable. Native binaries and scripts must be executable. An engine file alone gives no assurance about game data, libraries or server behavior.

Always complete local qualification and external join checks separately.

## Stage Linux depots from a Windows desktop

Run `node tools/stage-forge-steam.mjs --desktop PlayBound-SteamCMD.mjs` in the private agent folder. Transfer only the generated helper to the desktop. It uses the current reviewed app IDs and Linux file names and needs Node.js 20 or later. Use a fresh, dedicated SteamCMD installation from Valve under a standard user. Keep the SteamCMD folder separate from the staging folder and any other active job. Check disk space and hosting rights before downloading. From PowerShell, adjust the paths for your drives.

```powershell
node .\PlayBound-SteamCMD.mjs --list
node .\PlayBound-SteamCMD.mjs --download C:\SteamCMD-Forge\steamcmd.exe D:\ForgeBatch1 core-keeper unturned
```

The helper requests Linux depots with anonymous login. Use a new directory per batch without spaces. Replace the game list with `--all` only when all listed titles are authorized and capacity allows. Successful folders contain server files. Failed transfers remain in hidden-by-convention `.partial-*` directories. Only share `report.json` for progress review. Never share the SteamCMD installation, login files or raw logs.

Transfer successful game directories privately to an authorized Ubuntu staging machine under a common parent. Preserve spelling and case. Windows filesystems can lose case distinctions, executable permissions and links. Run the import as an unprivileged user against a new destination.

```sh
node tools/prepare-forge-games.mjs --desktop "$HOME/ForgeBatch1" "$HOME/verified-1" core-keeper unturned
```

The importer rejects links, restores owner execute permission for catalog binaries on fresh copies and checks the manifest and required files independently of the desktop report. A failed batch stays in `pending`. The report cannot prove asset integrity or runtime compatibility. For full content verification, run SteamCMD validation on Ubuntu before provisioning. If files conflict or ancillary tools fail, stage the affected title directly on Ubuntu. Complete the installation and qualification steps below before enabling rooms.

## Provision selected profiles

After installing the private runtime, stop its units and create a staging directory readable by the service account. Run this on the Ubuntu host. The command works for a new installation or for adding games. It leaves existing profiles alone and requires every selected package to pass before publishing the batch.

```sh
sudo python3 -I -B /opt/playbound-host/agent/tools/install-forge-runtime.py --provision /srv/staging wolfenstein-enemy-territory freedoom:zandronum
```

A supplied package takes priority over automatic downloads. Local publisher archives need the matching companion files listed under Package details. For engine-only downloads, put owner assets under `openmohaa.data/main`, `battlefield-1942-anthology.data/mods` or the listed `re-volt-rvgl.data` subfolders. Windows depots on Ubuntu require Wine. Keep account credentials out of staging. Run qualification and approve each game separately before serving players.

## Stage Steam packages on Ubuntu

The private bundle includes a downloader for 18 reviewed Steam server app IDs. Use a separate, unprivileged staging account with SteamCMD installed at `/usr/games/steamcmd`. Choose only games you are entitled to host. Check disk and transfer limits first. A depot can require tens of gigabytes. The commands below run from the extracted agent folder.

```sh
node tools/stage-forge-steam.mjs --list
node tools/stage-forge-steam.mjs --download "$HOME/forge-batch-1" core-keeper unturned
```

The download command uses anonymous SteamCMD access and a new destination. It validates the public build, manifest, required files and executable permissions before moving each package out of its temporary directory. Failed games stay under `.partial-*` and the batch returns a nonzero exit code. Other games in the batch can finish independently. The downloader never replaces a previous batch. Review successful directories with the repository coverage command using `--staged`.

These files still require per-game preparation, isolated runtime installation and local qualification. The downloader does not install to a live game directory, provision licenses or tokens, run a server or grant approval. Test Steam access separately. File verification cannot establish player connectivity.

## Prepare the 20 non-SteamCMD profiles

Run these alternatives from the extracted agent folder. The first tries the nine reviewed publisher downloads where local files are missing. The second works entirely offline. Neither command invokes SteamCMD. The third checks a smaller offline selection for installation.

```sh
node tools/prepare-forge-games.mjs --without-steam /srv/staging "$HOME/nonsteam"
node tools/prepare-forge-games.mjs --offline /srv/staging "$HOME/offline"
node tools/prepare-forge-games.mjs --offline /srv/staging "$HOME/single" triplea
```

Use `--list` or the bundled `requirements.json` for exact URLs, sizes, SHA-256 checksums, archive names and companion files. Place an unmodified publisher archive in the staging parent with the indicated name, such as `openmohaa.archive`. Extraction uses the same pinned checks as a direct download. An existing package directory takes precedence over the archive. A failed local check never triggers a download.

| Reviewed package | Additional preparation |
| --- | --- |
| Vintage Story | .NET 10 runtime on Ubuntu x64 |
| TripleA | Java 25, compatible maps and authorized lobby access |
| OpenMoHAA | Owner-supplied Medal of Honor data including main/Pak0.pk3 |
| ET Legacy | Matching etmain packages downloaded automatically |
| BombSquad | Reviewed local controller wrapper and runtime isolation |
| Trackmania | Windows LAN uses the full [Ubisoft dedicated server archive](https://nadeo-download.cdn.ubi.com/trackmania/TrackmaniaServer_Latest.zip). Extract it and select the folder containing TrackmaniaServer.exe. Keep all four files under Packs and the 25 training maps together. Only allow trusted players on the LAN. Public hosting requires separate account configuration. |
| Zandronum | Freedoom IWAD and matching PK3 files downloaded automatically |
| RVGL | Compatible game assets, libraries and display setup |
| Battlefield 1942 | Compatible data, maps and server configuration |

For incomplete batches, inspect `report.json` and `pending/`. Complete engine-only folders with the required files privately. Recheck a complete subset with `--copy` against that pending directory and a fresh destination. A missing game must never trigger approval of another game. Use the host checklist for requirements beyond the files tested here. Some manually supplied games still require a Steam license.

## Plan and assemble a mixed selection

From the agent directory, run the first command to inspect all 38 optional recipes without downloading or starting anything. A local package takes precedence, including when it is incomplete. The output marks each game for copying, SteamCMD, direct publisher download or manual staging.

```sh
node tools/prepare-forge-games.mjs --plan /srv/staging
node tools/prepare-forge-games.mjs --download "$HOME/triplea-batch" triplea
node tools/prepare-forge-games.mjs --assemble /srv/staging "$HOME/mixed-batch" triplea core-keeper quake-ii-enhanced:original
```

The second command uses the reviewed TripleA server release. It checks the source archive and extracted JAR separately. Provision the reviewed Java 25 runtime, compatible maps and hosting authorization before attempting a lobby connection. The third command combines local packages with downloads for missing selections. Use an unprivileged staging account. Only select games you can host. Steam downloads can be large.

The tool keeps incomplete selections under `pending/` and reports the result per game in `report.json`. It creates no profile on failure. Correct the staging inputs and choose a fresh output directory. A successful selection produces `games/` and disabled profiles. Runtime approval is always separate.

## Local control

Use a prepared host with the unprivileged `playbound` service account, writable `/var/lib/playbound-host`, the paired `pbconnector` account and Node at `/usr/bin/node`. The root-owned `/opt/playbound-host` must already exist. Provision engine files and required helpers at their recipe paths. Keep the runtime separate from the Arena installer.

Extract a trusted package under a root-controlled directory such as `/root/forge-release`. Run these commands from the extracted `agent` directory or the staged `forge-runtime` directory. The first checks for missing, altered and unexpected files. Verify the source of the archive separately. The second requires root, refuses existing installations and copies the controller and three inactive units. It reloads systemd without starting a game, enabling the socket or opening firewall ports.

```sh
python3 -I -B tools/install-forge-runtime.py
python3 -I -B tools/install-forge-runtime.py --install
```

The controller runs from `/opt/playbound-host/agent`. Only the connector account can access its socket. It does not open the Arena HTTP port or run fleet updates.

## Prepare a new host

From the agent directory, inspect the installation keys, directories, Steam app IDs, ports and isolation requirements. The bundle also contains this inventory in `requirements.json`. The CSV includes required companion files for packages that need them.

```sh
node tools/prepare-forge-games.mjs --list
```

For a fresh host after controller installation, keep the host services inactive. Grant the playbound account read and traversal access to the staging tree. Supply the absolute staging parent and all selected keys together. The following example copies one already staged package.

```sh
sudo python3 -I -B /opt/playbound-host/agent/tools/install-forge-runtime.py --prepare-games /srv/staging quake-ii-enhanced:original
```

The installer refuses an existing games directory or room profile. The playbound account copies and verifies the selected files. The installer publishes the games and a root-owned, unapproved profile only after the whole selection passes. Review the player limits, dependencies and isolation settings before qualification. Skip manual profile creation if this succeeds.

### Add games later

After stopping all rooms and disabling the socket and service, use this command to extend an existing installation prepared by this installer. The games parent must be root-controlled and traversable by the service group. Keep the profiles at mode 0640 with owner root:playbound. Use a maintenance window with no concurrent edits or service starts.

```sh
sudo python3 -I -B /opt/playbound-host/agent/tools/install-forge-runtime.py --add-games /srv/staging triplea
```

The installer rejects existing profiles and destination folders. New games start disabled. It preserves other profiles and saves and rolls back newly moved packages if publication fails. Prepare additional private assets and qualify before approval.

For a separate rehearsal, run either command below as an unprivileged staging user. Each requires a new output directory. The Steam option uses the same reviewed app IDs and SteamCMD requirements as the downloader.

```sh
node tools/prepare-forge-games.mjs --copy /srv/staging "$HOME/forge-check" quake-ii-enhanced:original
node tools/prepare-forge-games.mjs --steam "$HOME/forge-steam" core-keeper unturned
```

Review `report.json`. A successful batch contains `games/` and a draft `forge-rooms.json`. Keep failed batches in isolation. When using a successful batch as staging input, use its `games/` directory and ensure the service account has access. Neither command starts games or grants approval.

## Select games manually

Run `sudo -u playbound /usr/bin/node /opt/playbound-host/agent/forgeRuntime.js --inventory` to list the candidate paths and file access for all 38 optional games. Supply individual keys to narrow the report. A readable Windows image or executable native launcher still needs matching assets, dependencies and a successful lifecycle check.

Use the keys from the optional Ubuntu runtime column in the CSV. Run the following command to print a draft for the prepared packages. Add more keys separated by spaces. All profiles start unapproved. The command leaves existing settings untouched.

```sh
cd /opt/playbound-host/agent
node forgeRuntime.js --profiles quake-ii-enhanced:original
```

Review the output and place the selected profiles in `/etc/playbound/forge-rooms.json` with owner `root:playbound`, mode `0640` and root-controlled parent directories. A private Quake II Original test uses this file.

```json
{
  "quake-ii-enhanced:original": { "players": 6, "approved": false }
}
```

Use a player allocation from 2 through 16 within the engine's limits. Engine-specific allocation rules still apply. The service accepts an optional `resourceLimits` object and existing host-compatible `sealedToken` where required. Never put a plaintext token in the catalog or a launch argument. The service creates one stable room per profile. It uses the recipeâ€™s existing private customer isolation rules. RVGL keeps player limits in its own lobby.

## Inspect readiness

Run this command as the service account before and after qualification. Omit the game key to check all configured packages. It reads profiles and local evidence without starting a game. It exits nonzero if any selected profile needs attention.

```sh
sudo -u playbound /usr/bin/node /opt/playbound-host/agent/forgeRuntime.js --check
```

A missing or inaccessible package needs installation or a permissions check. A missing or expired record requires a fresh qualification. A profile awaiting approval has passed the local lifecycle checks. A ready result describes local evidence only. Verify remote play separately.

Use `sudo -u playbound /usr/bin/node /opt/playbound-host/agent/forgeRuntime.js --report` for a JSON inventory of all 38 profiles. It includes only game keys and local status.

## Approve or revoke a qualified selection

After the lifecycle test and the manual checks in steps 1 and 2 below, run the first command for the exact games you reviewed. The second command removes approval when needed. Both require stopped rooms and inactive services. A failed qualification unit may remain in the failed state while other successful games are reviewed.

```sh
sudo python3 -I -B /opt/playbound-host/agent/tools/install-forge-runtime.py --approve triplea
sudo python3 -I -B /opt/playbound-host/agent/tools/install-forge-runtime.py --revoke triplea
```

Supply additional keys separated by spaces. Approval checks the whole selection twice as the service account and records the qualified build in the protected profile. Changing the engine, a tracked companion file or the allocation requires fresh evidence and approval. Older profiles with only an approval flag require approval again. Revocation works even when a package is gone. These commands leave services inactive.

## Release checks

1. With all rooms stopped and the private socket and service inactive, run `systemctl start playbound-forge-qualify.service`. Read the results with `journalctl -u playbound-forge-qualify.service`. It checks every configured profile, including profiles awaiting approval. Each engine must start on its assigned port, restart and stop. A failure produces a nonzero service result. Successful profiles have separate local records in `/var/lib/playbound-forge`.
2. Confirm account registration, edition, applicable native queries, port leases, resource limits, save safety and recovery under the hosting checklist before using `--approve` for that profile. Do not approve fixtures. Configuration alone cannot activate a game. Requalify after engine, data, helper, policy or allocation changes. The local record covers the selected executableâ€™s path and metadata, known Steam manifest metadata when present, key controller and recipe files at process startup, profile, allocation and credentials. It does not hash every asset.
3. Run `systemctl enable --now playbound-forge.socket`. The next connector poll activates the service. Only approved, qualified games appear on that machine. The base Ubuntu and Windows planner estimates do not assume these packages are present.
4. Use My Servers to start, inspect, restart and stop a room. Occupancy comes from the engine's local query when available. Missing readings stay unknown. Player allocation is configured locally. The private adapter does not expose map changes, console input, kick, file editing or backup/restore through the connector. Use the engineâ€™s isolated data procedure for backups. Never modify live world files.
5. On Orbit, review each requested protocol, port and guest address in the native dialog. All public ports for the room change together. Reserved internal ports are excluded. Games using a relay without public endpoints have no direct guest rule. Cloud access persists until removed.
6. Before changing profiles, requalifying or removing the connector, stop every room through My Servers and confirm shutdown. Disable the socket and stop the service. Disconnecting the connector alone does not stop a running game or remove cloud resources.

If the active profile loses approval or its engine changes, the next status check offers Stop only. New launches and automatic restarts require current evidence. Stop rooms before editing or deleting profiles. Restart the service after changing the profile list or granting approval so it reads the new configuration.

## Local verification scope

The repository tests exercise all 38 optional mappings with simulated processes, including actual Python-to-Node socket messages and offline Orbit rule changes. The packaged service rejected all absent packages in an isolated namespace. A disposable UDP process also exercised activation, stable ports, launch arguments and shutdown. These results cover the controller. They do not certify any of the 38 game binaries or live AWS networking.

### Private GOG imports

For Quake II Original or Soldier of Fortune, point the preparation tool at the parent of the original GOG folders `Quake II` and `Soldier of Fortune` with publisher staging enabled. Select only the game IDs you intend to stage. The importer checks each required file against its pinned SHA-256 and excludes local settings, saves and unrelated files. A manually prepared server folder takes precedence.

For offline Quake II preparation, also supply the pinned Ubuntu amd64 package as `yamagi-quake2-core.deb` in the source directory. Keep licensed game files on the authorized host.
