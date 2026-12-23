# Native Windows pilot

The native service ships separately from the Electron launcher. See the [release plan](../../docs/self-hosted-windows-plan.md).

## Upgrading a Windows test service

Run the signed release preparation script before shipping the launcher. It verifies the publisher and compares the service's `--describe-forge` profiles with the Windows catalog. The launcher only offers **Upgrade to Forge** for a release pinned with upgrade support.

Stop all test rooms, then use My Servers on the service owner's account. The launcher checks enrollment and machine capacity before requesting Windows approval. The installer preserves the service identity and settings, checks Forge mode after restart and attempts rollback on startup failure. Pairing happens after that check. If pairing fails, reconnect the upgraded service without repeating the conversion.

The full disposable Windows qualification job exercises test-service conversion on Server 2022 and direct Forge installation on Server 2025. Both must report Forge mode before room checks.

## Windows simulation and lobby checks

Run the isolated qualification commands for `freeciv`, `openttd`, `hurry-curry` and `hypersomnia` with the matching server packages. The staging script includes the private archive reader for Freeciv, OpenGFX for OpenTTD, and maps and recipes for Hurry Curry!. Hypersomnia uses the publisher’s Windows archive with a pinned digest. Recheck the digest and map behavior when that archive changes.

Freeciv uses TCP 5556 and OpenTTD uses TCP and UDP 3979. Both write a temporary save before replacing the current world. Verify save and restore under the Windows service identity on a clean host. OpenTTD requires access to its own console. Hurry Curry! uses TCP 27032 with a voting lobby. Hypersomnia uses UDP 8412 and takes its map and player limit from the room configuration.

## Windows room checks

The Windows service can run one OpenArena room, one Teeworlds room and one DDNet edition room at the same time. It also supports independent TCP lobbies for OpenRA (1234), OpenHV (1255), OpenE2140 (1275), Combined Arms (1295), Tiberian Dawn HD (1315), Romanov’s Vengeance (1335) and Crystallized Nexus (1355). Match settings are managed in the lobby. The DDNet 20.2 server lives in its own directory with its own map files and settings. Forge uses UDP 28460 for DDNet. The Windows Orbit bootstrap permits the owner's IPv4 only. Earlier agents only offer the games they report.

### Additional Windows pilot packages

| Game | Port | Controls and state |
| --- | --- | --- |
| YSoccer | TCP and UDP 24500 | The match lobby manages teams and rules. |
| Mindustry | TCP and UDP 6567 | Player limit and survival save with a local server script. |
| RimWorld Together | TCP 25590 | Player limit and planet snapshot. Players keep their colony saves separately. |
| Luanti | UDP 30000 | Minetest Game, player limit, world backup and graceful shutdown. |
| OpenRCT2 | TCP 11753 | Player limit and shared park. The server begins with Electric Fields by BIGAL and waits for a confirmed save when stopping. |
| SuperTuxKart | UDP 2759 | LAN lobby for two through eight players. Only settings are backed up. |
| Warzone 2100 | TCP 2100 | Private lobby, three maps and a map and player limit snapshot. |
| Unvanquished | UDP 27976 | Three maps, player limit and live server queries. |
| Red Eclipse | UDP 28801 and 28802 | Eight maps and player limit. The adjacent port handles queries. |
| Morrowind (TES3MP) | UDP 25565 | World backup, restore and graceful shutdown. The service profile needs a writable Documents folder with no conflicting TES3MP configuration. |

The newer pilot profiles require native Windows qualification before launch.

| Game | Port | Controls and state |
| --- | --- | --- |
| OpenSpades | UDP 32887 | Two CTF maps, player limit and settings snapshot. Includes a private Python runtime and pinned wheels. |
| AssaultCube | UDP 28763 and 28764 | LAN rotation, server query and player limit snapshot. Requires 32-bit application support. |
| Veloren | TCP 14004 | Authenticated world with a database snapshot. Port 14005 stays on loopback. |
| Space Station 14 | TCP and UDP 1212 | Required account authentication, server queries, player limit and saved preferences. Active rounds restart. |
| SRB2Kart | UDP 5029 | Three maps and a player limit snapshot. Requires 32-bit application support. |

AssaultCube and SRB2Kart use the verified archive reader in an administrative extraction directory. Setup extracts the server files without running the game installers. The deployment account needs Windows Installer access.

The pilot checks free space before downloading. Allow 43,000 MiB on one drive or 13,500 MiB for downloads and 29,500 MiB for installation on separate drives. Mindustry and YSoccer use a private Temurin 21 runtime. Repair and removal require all rooms stopped. A new Windows Orbit host limits game ingress to the approved owner's IPv4. No extra discovery port is opened for SuperTuxKart. Check direct connections from another machine.

For the native regression test, use an isolated, non-administrator Windows session and a disposable Debug build directory. Keep the test network private because the engines can listen on all interfaces. Stage the verified archives from `windowsStrategy.json`, `windowsNative.json` and `windowsServers.js` under the DLL's adjacent `game` directory. Include both the `packages` and `components` exports from `windowsServers.js` using their exact filenames. Run the Debug DLL with `--stage-strategy-fixture` to verify and extract the archives. Set `PB_TEST_DLL` and `DOTNET_ROOT`, then set `PB_TEST_STRATEGY=1`, `PB_TEST_JAVA=1` and `PB_TEST_NATIVE_WORLDS=1` before running `node --test self-hosted/windows/strategy.test.cjs`. Test rooms add 20000 to their assigned ports. This check exercises room lifecycle, limits, backups, restore and recovery independently of registration.

Run `node self-hosted/windows/teeworlds.test.cjs` from the repository root with `DOTNET_ROOT` pointing to the .NET 10 SDK, `PB_TEST_DLL` pointing to the temporary agent DLL and `PB_TEST_BOTH=1`. Stage the checksum-verified game packages in the DLL's adjacent `game` directory first. Use a disposable directory. This check starts local processes on loopback, changes maps and verifies recovery without registering a Windows service.

## Private Windows matches

| Game | Public endpoint | Room settings |
| --- | --- | --- |
| ET: Legacy 2.86.2 x64 | UDP 27950 | Five verified maps, player limit and reported human and bot counts |
| Freedoom with Zandronum 3.2.1 | UDP 10666 | MAP01 through MAP06 and player limit |
| BombSquad 1.8.11 | UDP 43210 | Player limit |

The Windows agent verifies the engine and data archives separately before installing them. Match backups preserve the selected map and player limit. Ubuntu uses its own room controls. Keep Fuel Dump disabled on Windows pending a fix for the startup crash.

## BombSquad

The Windows installer uses the [official headless distribution](https://ballistica.net/downloads). Forge starts a private, unlisted session with authenticated clients. Use UDP 43210 for direct connections. The Windows firewall rule targets BombSquadHeadless.exe. The Python manager reads the room settings from the service state directory. Backup and restore cover the player limit (2–8). Ubuntu hosts still require separate preparation.

## Battlefield 1943 Reborn

Install a Forge or Orbit Windows agent with the Reborn manager. Only the public server tools ship with it. Owners must supply their own World XBLA archive on each machine.

1. Stop managed rooms. On the Windows host, copy your archive into `C:\Program Files\PlayBound Native Pilot\state` as `battlefield-1943.zip` with administrator approval. Keep your original. Allow about 2 GB of free space.
2. Restart the **PlayBound Native Pilot** service. The service checks the known package inside the ZIP and runs the manager's importer in a private staging directory. It leaves existing game data alone. An invalid archive leaves Reborn unavailable without blocking other games.
3. Wait for the machine inventory to show **Battlefield 1943 Reborn**. Start the room, then use direct connect on UDP 18300. Keep the management interface on loopback. The original game has no hosting entry.

The ZIP can be removed from service state after a successful import. For isolated qualification, put it under `qualification` beside the test executable instead of under service state. Run `PlayBoundPilot.exe --qualify-game battlefield-1943:reborn` as a normal user with the server ZIP in `game`. Keep owner files outside source control and release packages.

## Reproduce locally

Use a Windows x64 test machine, .NET 10 SDK, Node and the [local pilot prerequisites](../../launcher/services/selfHosted/README.md) for the isolated database. WSL and SSH are unnecessary for this path. From the repository root in PowerShell run

```powershell
dotnet publish .\self-hosted\windows\PlayBoundPilot.csproj -c Release -o D:\PlayBound\SelfHosted\NativeTest\pilot
Set-Location launcher
.\node_modules\electron\dist\electron.exe .\scripts\local-host-pilot.cjs --native-windows
```

This opens a separate WindowsLauncher development profile. On the test PC the desktop shortcut **PlayBound Windows Server Test** opens this profile. In My servers choose Install and start on a clean installation. The launcher prepares checksum-pinned game files and requests elevation for the locally built unsigned pilot. Approve only a build you trust. Setup registers PlayBoundNativePilot under its own virtual account, copies verified game content to Program Files and starts the service. The service accepts commands on a machine-local named pipe scoped to the enrolling Windows user. No firewall changes.

[OpenArena 0.8.8](https://sourceforge.net/projects/oarena/files/) provides the maps, game data and COPYING. The original oa_ded.exe crashed on this test PC. [OmegA 3.4.2](https://github.com/Bishop-333/OmegA-engine/releases/tag/v3.4.2) runs in dedicated mode with IPv4 loopback on UDP 27969. The local test party is disposable. No invitations are sent. The launcher can close while the service remains active. Disconnect only closes the test session. Stop the game explicitly before choosing Uninstall agent to unregister the service. Game files and state remain on disk.

## Verification

From launcher with the installed service running and no players connected, use

```powershell
$env:PLAYBOUND_NATIVE_LIVE='1'
node --test services/selfHosted/native.test.js services/selfHosted/remote.test.js services/workspaceApi.test.js
$env:PLAYBOUND_NATIVE_TEST='1'
$env:PLAYBOUND_LOCAL_TEST='1'
.\node_modules\.bin\playwright.cmd test local-host.spec.js
```

The live test cycles all seven maps, checks stop/start and restores the starting map. The Electron test changes maps through overlay IPC and the server manager, tests a disposable party and restarts on oa_dm3. Do not run the two live tests concurrently. From platform run Vitest on src/lib/selfHosted without live flags.

## Before widening availability

- Verify signed clean-machine setup from the button, denial, repair, removal, service restart, boot persistence and crash recovery in disposable VMs. The development installer is fixed to the pilot paths and is not an updater.
- Separate the game process identity and supervisor from the agent, implement reliable process-tree recovery, expand structured logs and stage signed updates. Review package licenses and distribution obligations before publishing.
- Replace the disposable gateway and session identity with persistent enrollment and an independent remote job client. Validate external network and account isolation before enabling VPS, public access or remote parties.

## W2 recovery and release checks

The native pilot runs as NT SERVICE\\PlayBoundNativePilot. Repair stages a replacement and verifies game package hashes before stopping the service. It preserves state, replaces only missing or damaged game files plus the host executable, waits for the pipe and saved map, and restores the prior binaries on failed verification. This is a development-only manual operation. Do not run it on an occupied room. Uninstall removes the registration and retains files.

The agent owns a Windows Job Object. An unexpected agent exit clears its game process tree. Windows is configured for restart delays of 5, 15 and 60 seconds followed by no more retries until the failure counter resets. Unexpected game exits are retried up to three times in two minutes. A manual Start clears the pause. The ordinary launcher is never a member of the service job.

### Isolated recovery test

From the repository root on the pilot PC after the initial setup, publish the same sources to an independent directory. This test needs an idle UDP 27968. It uses its own pipe, game files and running map. It intentionally terminates only the child it launched and asks the test agent to simulate game crashes. It does not restart the installed service.

```powershell
dotnet publish .\self-hosted\windows\PlayBoundPilot.csproj -c Release -o D:\PlayBound\SelfHosted\NativeTest\recovery
$env:PLAYBOUND_RECOVERY_TEST='1'
node --test .\self-hosted\windows\recovery.test.cjs
```

### Clean VM acceptance

Use a disposable Windows 11 x64 snapshot without the SDK, Node, WSL or any prior service. Use an explicitly approved signed candidate and the matching packaged setup flow. This pilot's development launcher shortcut is not a distributable installer. Run Verify-Pilot.ps1 with -Agent pointing to the candidate and -ExpectedSigner set independently to the approved signing certificate thumbprint. Repeat with -CheckRunning after each successful start. The verifier does not sign or trust any certificate.

1. Reject the elevation dialog first. Check that no service or machine reservation remains, then retry. Verify the publisher, estimated storage, progress and time to first query.
2. Change to oa_dm4 and close the launcher. Verify the service, external query from the same VM and exactly one child. Sign out, then reboot the disposable VM and verify oa_dm4 before manually reopening PlayBound.
3. Try an invalid archive and an interrupted download. Repair with valid files. In an isolated snapshot simulate failed health verification and confirm rollback. Compare the prior executable digest and map.
4. Stop the room, reboot and confirm it stays stopped. Uninstall and reinstall. Verify owner data remains, no duplicate service is created and no public firewall rule exists.
5. Record OS build, candidate digest, signature, timings and results. Repeat on the planned Windows Server images before enabling VPS enrollment.

### Isolated Windows trials

The following profiles are included in the next Windows service build. All seven passed local qualification on Windows x64. Release requires publishing the matching signed service and launcher. The table lists the machine ports. Orbit restricts ingress to the configured address.

| ID | Server port | Local checks |
| --- | --- | --- |
| flightgear | UDP 5000 | Two-way aircraft position relay, including restart |
| bzflag | TCP and UDP 5155 | Free-for-all settings |
| battle-for-wesnoth | TCP 15000 | Lobby |
| hedgewars | TCP 46631 | Lobby |
| 0ad | UDP 20595 | Two random maps, 2–8 players |
| xonotic | UDP 26000 | Six deathmatch maps |
| terraria | TCP 7777 | World creation, save, backup and restore |

Use a disposable Windows x64 VM without public ingress or personal data.
Use a regular interactive account. Start with a fresh copy of the trusted pilot
build in a user-writable staging directory, separate from the installed service.
Allow space for the archive, temporary extraction and server files. Terraria
also needs .NET Framework 4.8. Check distribution rights before obtaining
packages. WinGet installer manifests supply five archive hashes. Terraria
uses the same publisher ZIP as the Ubuntu adapter.

The FlightGear archive under platform/public/hosting/agents contains the executable, corresponding source, license and build instructions. To reproduce the archive, use the exact LF checkout of the build script. On Debian 13 x64, run the following
from the repository root with Bash, curl, dpkg-deb and Python 3 available.
The build extracts a checksum-pinned MinGW toolchain into a temporary directory.
A second argument can supply an offline cache containing fgms.tgz and the seven
Debian package files with their original names.

```sh
bash self-hosted/ci/build-fgms-windows.sh ./flightgear.zip
```

Copy flightgear.zip into the trial build's game directory. Keep the original
archive together with its source, license and build script. From the Windows
repository checkout, verify it and run the qualification command.

```powershell
node self-hosted/ci/windows-candidates.cjs --stage C:\PilotTrial\game flightgear
if ($LASTEXITCODE -ne 0) { throw "Relay verification failed" }
C:\PilotTrial\PlayBoundPilot.exe --qualify-game flightgear
if ($LASTEXITCODE -ne 0) { throw "FlightGear qualification failed" }
```

The relay starts with tracking, telnet and admin listeners disabled. The
qualification check sends two distinct FlightGear position packets over
loopback, validates both pilots' received positions, restarts the server and
repeats the exchange. The offline connector harness also accepts
`--probe-flightgear` for a running test relay on UDP 5000.

To check an archive without launching the game, copy the compiled offline
connector harness into a disposable directory. Place the ZIP in its game
subdirectory and run `dotnet Offline.dll --check-staged flightgear`. This
uses the installer's hash, extraction, executable path and rollback checks.
The same command accepts all registered Windows profiles with their required
packages, including standard installs. Run it from an isolated test directory. It never writes a qualification marker.

For a batch of Windows servers, stage an explicit selection from the repository root. The tool accepts
the native, Java and OpenRA engine profiles and stages only their required packages.
Mindustry and YSoccer share one Java installation, so selecting either stages both JARs.
OpenArena, Teeworlds and DDNet use the separate base service checks.
Licensed imports still require the owner's files. The tool rechecks
existing archives in the destination before downloading. Offline operators
can supply the matching files as bzflag.archive, battle-for-wesnoth.archive,
hedgewars.archive, 0ad.archive, xonotic.zip and terraria.archive and terraria-xna.msi. The five
.archive files require reader-6DC822569E77.msi in the same directory.

```powershell
node self-hosted/ci/windows-candidates.cjs --list
node self-hosted/ci/windows-candidates.cjs --stage C:\PilotTrial\game bzflag terraria
if ($LASTEXITCODE -ne 0) { throw "Staging failed" }
C:\PilotTrial\PlayBoundPilot.exe --qualify-game bzflag
if ($LASTEXITCODE -ne 0) { throw "BZFlag qualification failed" }
C:\PilotTrial\PlayBoundPilot.exe --qualify-game terraria
if ($LASTEXITCODE -ne 0) { throw "Terraria qualification failed" }
```

Each check uses a temporary server tree, the actual game port and a temporary
world. It checks process ownership of listeners, configured maps, restarts and
applicable snapshots. A new attempt clears previous evidence for that game.
Only a successful run writes game/&lt;id&gt;.qualified beside the archive. A
different agent build or archive invalidates the marker. The normal bundled installer verifies the archives independently and requires no marker.

Terraria uses the verified 7-Zip reader to extract private assemblies from Microsoft's pinned XNA Framework package. It runs in a private Windows pseudoconsole to receive the save-and-exit command. The installer leaves global runtime settings alone.

0 A.D. 0.28 uses a large-file NSIS variant. ZeroAd.cs streams the reviewed LZMA blocks through the verified reader and copies the required files to fixed destinations. A new publisher build needs a fresh offset review before updating the digest. Retest both maps and the game port.

## Checking the Windows build before signing

From the repository root, compare the built service with the launcher’s installer list, manifest hashes and owner import IDs. Run this before using a signing operation.

```powershell
& $servicePath --describe-forge | node launcher/services/selfHosted/forgeCatalog.js
```

Set `$servicePath` to the local PlayBoundPilot.exe. A mismatch must be resolved before publishing. A match checks compatibility only. Game imports still require the matching files and local startup test.

## Optional Windows game imports

In the launcher, stop the rooms on the paired PC and choose **Import game**. Select the local installation below. Files stay on the host. The service checks the exact reviewed build, tests startup and restart, then asks for Windows approval to install the prepared files. An older signed service without the corresponding owner profile cannot import it. A game update that changes the selected files requires another package review.

| Game | Installation folder | Game port (UDP unless marked) | Players |
| --- | --- | --- | --- |
| Jedi Outcast | GOG GameData | 28070 | 16 |
| Soldier of Fortune Platinum | GOG Soldier of Fortune | 28910 | 16 |
| Arma Cold War Assault Remastered | GOG Remastered | 1985 | 16 |
| Alien Swarm Reactive Drop | Steam Alien Swarm Reactive Drop, or its free dedicated server (582400, build 25157705) | 28480 | 8 |
| Unfortunate Spacemen | Steam Unfortunate Spacemen Dedicated Server | 28490 | 16 |
| Quake II Original | GOG Quake II with baseq2 | 27986 | 16 |
| Necesse | Steam Necesse Dedicated Server | 14160 | 8 |
| Barotrauma | Steam Barotrauma Dedicated Server | 27220 | 16 |
| Core Keeper | Steam Core Keeper Dedicated Server | 1306 | 8 |
| Valheim | Steam Valheim dedicated server | 32456 | 10 |
| Unreal Tournament (1999) | UT99 469b server data with OldUnreal 469f RC8 Windows x86 | 27770–27771 | 16 |
| GoldenEye: Source | Steam Source 2007 Dedicated Server (310) with GoldenEye 5.0.6 Windows files | 27120 | 16 |
| Open Fortress | Source SDK 2013 Dedicated Server (244310, previous2021) + TF2 Dedicated Server (232250, build 27429231) + open_fortress | 27150 | 16 |
| Team Fortress 2 | Steam Team Fortress 2 Dedicated Server (232250, build 27429231) | 27015 | 16 |
| Rust | Steam Rust Dedicated Server (258550, build 27502668) | 32950–32951 | 12 |
| 7 Days to Die | Steam 7 Days to Die Dedicated Server (294420, build 27247313) | 32500 TCP and 32500–32503 UDP | 8 |
| Project Zomboid | Steam Project Zomboid Dedicated Server (380870) | 32801–32802 | 8 |
| Don't Starve Together | Steam Don't Starve Together Dedicated Server (343050), LAN only | 10999–11001 | 6 |
| Enshrouded | Steam Enshrouded Dedicated Server (2278520) | 33130 | 8 |
| Palworld | Steam Palworld Dedicated Server (2394010) | 33010 | 8 |
| Satisfactory | Steam Satisfactory Dedicated Server (1690800) | 32777–32778 | 8 |
| ARK Survival Evolved Dedicated Server | Steam 376030 build 21241282, The Island, private | 32970–32972 UDP | 8 |
| Renegade X | Windows x64, CNC-Canyon with RCON disabled, LAN only | 28500–28502 UDP | 8 |
| TF2 Classified | Steam 3557020, then 232250 for the stock TF2 VPK files. LAN only, ctf_2fort | 28470 UDP | 16 |
| TripleA | Extracted game-headless 2026-10.16.15815, then Temurin 25.0.5.1+2 Windows x64 JRE. Public lobby, no password | 3303 TCP | 16 |
| Counter-Strike Source | Steam Counter-Strike Source Dedicated Server | 27060 | 16 |
| Fistful of Frags | Steam Fistful of Frags Dedicated Server | 27650 | 16 |
| No More Room in Hell | Steam No More Room in Hell Dedicated Server | 27660 | 8 |
| Unturned | Steam U3DS | 27075 | 16 |
| Battlefield 1942 Anthology | Windows 1.61b dedicated BF1942_w32ded.exe alongside retail Mods/bf1942 data, Berlin Conquest | 14567 UDP, 22000 UDP local query | 16 |
| Trackmania | Complete TrackmaniaServer Windows distribution with all four packs and 25 training maps | 23520 TCP and UDP | 16 |
| Deus Ex · HX Co-op | Steam Deus Ex with HX 0.9.89.4, including System/HCC.exe | 7790–7791 UDP | 8 |
| Medal of Honor Allied Assault | OpenMoHAA 0.82.1 Windows x64 with original main/Pak0–6.pk3 | 12203 UDP | 16 |
| Re-Volt · RVGL Online | Full Windows x64 Online package | 2310 UDP | 16 |
| Vintage Story | Extracted Windows x64 server 1.22.7 with .NET 10 | 42420 TCP | 16 |

The reviewed Windows packages for this batch are Steam tool 232330 build 27426644, 295230 build 27595886, 317670 build 24996675 and 1110390 build 26977943. Use a clean Steam installation. Vintage Story uses the [official Windows x64 server archive](https://cdn.vintagestory.at/gamefiles/stable/vs_server_win-x64_1.22.7.zip), extracted into its own folder. Never distribute private game files in the launcher.

For Open Fortress select the SDK root, TF2 dedicated server root and open_fortress directory in that order. Use clean installs. The TF2 index and all 22 matching misc archives are required. Forge mounts those files locally and runs LAN Deathmatch on dm_2fort without a join password. Qualification checks the map and slot count from a second loopback address, restarts and stops the server.

Use a clean staging directory for custom imports. For UT99, extract the Maps, Textures, Music, Sounds and System folders from the LinuxGSM 469b server data (20261102), then overlay OldUnreal-UTPatch469f-Windows-x86.zip from v469f-rc8. Select the directory above System. The service runs only the Windows executable. Forge checks the Deck16 map and player limit over the query port during import. For GoldenEye, install Steam app 310 into a separate directory and extract the 5.0.6 Windows server archive beside srcds.exe. GoldenEye and Team Fortress 2 run in LAN mode. Team Fortress 2 imports 2Fort, Dustbowl, Badwater, Upward, Gold Rush, Turbine and Harvest. The included map cycle stays within this set.

Rust has no join password. Limit access at the network boundary before starting a room. Remote administration stays on loopback. 7 Days to Die uses Steam and LAN without EOS cross-play. It starts an unlisted, password-protected Navezgane world with the web dashboard off. The game enables a local-only console on a temporary loopback port for clean shutdown. Local accounts on that host can access the console. Use a trusted host.

Use **Copy join password** on the paired Windows PC to invite players to Unreal Tournament, 7 Days to Die, Project Zomboid, Enshrouded, Palworld, Satisfactory or Valheim. The web panel does not receive passwords. In Project Zomboid, run the client with `-nosteam` and use direct connect. The administrator login is `admin`. Don't Starve Together uses an offline Master shard without caves or a Klei token. Its LAN range differs from the online Ubuntu cluster.

For Satisfactory, let Forge claim the local server before connecting. Use **Copy admin password** in the launcher to create or load a world in the game's Server Manager. Keep that password private. The trial will stop if the Windows account already has server settings for port 32777. FactoryGame stores the live claim and worlds in the Windows service account's local application data. Keep these files when migrating the machine.

These profiles use fixed rules with start, stop, restart and status controls. Alien Swarm, Unfortunate Spacemen, Counter-Strike Source, Fistful of Frags, No More Room in Hell and Unturned run in LAN mode. The three Source trials verify the map-start event on each boot using fresh private console logs. Unturned uses PEI. Its Servers directory links to the protected Forge state directory during service installation, keeping saves separate from disposable program files. Vintage Story uses a private server with automatic router changes disabled. Keep the full server package intact, including debug symbols. Valheim also needs its adjacent UDP query port. Select Valheim in the import menu on the paired PC and use **Copy Valheim password** to share the generated password with invited players. The service stores it under its protected world folder. The launcher copies it to the Windows clipboard locally. It is never included in the hosting API response. Passing a local lifecycle test does not verify Internet reachability or a Steam master listing. Do not publish these private archives with the service.

Before release, check service-account permissions, reboot recovery and actual client connectivity on a clean installation. Verify the FlightGear archive is available at the pinned URL before releasing the launcher.

### Windows trial builds

Use `self-hosted/ci/qualify-windows-game.ps1` from an ordinary Windows test account with the .NET 10 SDK. The default inspection reads only the candidate folder. The script shares its checklist with Admin and the coverage report. For example, in PowerShell

```powershell
$trial = @{ Game = 'counter-strike-2'; Source = 'D:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive' }
./self-hosted/ci/qualify-windows-game.ps1 @trial
./self-hosted/ci/qualify-windows-game.ps1 @trial -Mode Measure
# After independent review of this specific build and package
./self-hosted/ci/qualify-windows-game.ps1 @trial -Mode Qualify -ReviewedHash $approvedDigest
```

Use the same flow for Arma 3 and Factorio. For ARK Ascended, omit `-ReviewedHash` because the test binary already pins the reviewed archive. Qualify runs the actual server in a disposable test directory on the TEMP drive. It requires room for the archive and its extracted copy. It never upgrades the installed service or enables a game in the release. ANEURISM IV inspection explains the Ubuntu path without requiring a Windows folder.

The customer installer excludes all four native trials below. ANEURISM IV uses Ubuntu only. Its Steam tool 2832030 ships a Linux server. A bundled Steamworks DLL alone cannot host it on Windows.

Run `pwsh -File self-hosted/ci/verify-windows-imports.ps1` from the repository root with .NET 10 on PATH to exercise configuration, import, tampering and rollback checks with inert test files.

Use a separate, non-elevated Windows test account. Keep discovery, public registration and paid cloud deployments off during these tests. The test harness does not need Steam credentials.

| Trial | Clean folder required | Local checks |
| --- | --- | --- |
| Factorio | Full Windows standalone ZIP extracted, containing `bin/x64/factorio.exe` and `data/base` | UDP 34197, private base game with 16 slots, create, save, reopen and save again |
| Arma 3 | Windows dedicated server from Steam tool 233780, including keys and BattlEye | UDP 2402 and query 2403, 16 slots, password, Stratis or its waiting lobby |
| Counter-Strike 2 | Windows Steam app 730 folder containing `game/bin/win64/cs2.exe` | UDP 27030, private Dust II LAN server with 16 slots. Public registration needs a separate test. |

1. Build the service in Debug with .NET 10. Run `PlayBoundPilot.exe --check-windows-trials` for offline configuration checks. This starts no game.
2. Run `PlayBoundPilot.exe --prepare-game ID FOLDER` with the slug `factorio`, `arma-3` or `counter-strike-2`. The first pass prints a SHA-256 and rejects the unknown package. Verify its publisher, version and contents before trusting any digest. Ensure there is space for the original files, the staged ZIP and the extracted copy.
3. After independent review, build a separate Debug copy with the appropriate MSBuild property `-p:ReviewFactorio=SHA256`, `-p:ReviewArma3=SHA256` or `-p:ReviewCS2=SHA256`. Release builds ignore these properties. Run preparation again and then `PlayBoundPilot.exe --qualify-game ID`. The qualification must complete using the actual server binaries.
4. Record the results and version before moving any profile to the release catalog. Verify password handoff, firewall ports, a separate client connection and the installed service on a clean Windows host. A passing configuration test alone cannot enable the profile.

### Development only — ARK Survival Ascended

The Windows Steam 2430930 build 27513674 fingerprint is recorded under DEBUG.
The Island uses TheIsland_WP, UDP 33100–33102, eight slots with -WinLiveMaxPlayers,
a generated join password and disabled RCON. This profile has **not** run on Windows.
Use a separate host with at least 10 GiB free plus headroom for the OS and players.
Require startup, port ownership, save, restart and clean stop before release.
See [ARK memory guidance](https://ark.wiki.gg/wiki/Dedicated_Server_Setup) and
[Ascended launch options](https://dedicatedgaming.co.uk/news/ark-survival-ascended-dedicated-server-setup/).
