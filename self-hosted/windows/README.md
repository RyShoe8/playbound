# Native Windows pilot

Private development milestone W1. See [release plan](../../docs/self-hosted-windows-plan.md). This agent is separate from the Electron launcher build. No production enrollment, updates, traffic relay or billing.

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

The pilot checks free space before downloading. Allow 24,500 MiB on one drive or 8,300 MiB for downloads and 16,200 MiB for installation on separate drives. Mindustry and YSoccer use a private Temurin 21 runtime. Repair and removal require all rooms stopped. A new Windows Orbit host limits game ingress to the approved owner's IPv4. No extra discovery port is opened for SuperTuxKart. Check direct connections from another machine.

For the native regression test, use an isolated, non-administrator Windows session and a disposable Debug build directory. Keep the test network private because the engines can listen on all interfaces. Stage the verified archives from `windowsStrategy.json`, `windowsNative.json` and `windowsServers.js` under the DLL's adjacent `game` directory. Include both the `packages` and `components` exports from `windowsServers.js` using their exact filenames. Run the Debug DLL with `--stage-strategy-fixture` to verify and extract the archives. Set `PB_TEST_DLL` and `DOTNET_ROOT`, then set `PB_TEST_STRATEGY=1`, `PB_TEST_JAVA=1` and `PB_TEST_NATIVE_WORLDS=1` before running `node --test self-hosted/windows/strategy.test.cjs`. Test rooms add 20000 to their assigned ports. This check exercises room lifecycle, limits, backups, restore and recovery independently of registration.

Run `node self-hosted/windows/teeworlds.test.cjs` from the repository root with `DOTNET_ROOT` pointing to the .NET 10 SDK, `PB_TEST_DLL` pointing to the temporary agent DLL and `PB_TEST_BOTH=1`. Stage the checksum-verified game packages in the DLL's adjacent `game` directory first. Use a disposable directory. This check starts local processes on loopback, changes maps and verifies recovery without registering a Windows service.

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

The Windows pilot has seven opt-in build profiles. Each uses a pinned archive and
a fixed server command. The standard launcher and Lightsail installer exclude
all seven. They do not open any new firewall ports.

| ID | Server port | Trial coverage |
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

FlightGear uses a separate source build. On Debian 13 x64, run the following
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
The same command accepts the other trial IDs on Windows with their required
packages. It never writes a qualification marker.

For the other six games, stage an explicit selection from the repository root. The tool rechecks
existing archives in the destination before downloading. Offline operators
can supply the matching files as bzflag.archive, battle-for-wesnoth.archive,
hedgewars.archive, 0ad.archive, xonotic.zip and terraria.zip. The four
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
different agent build or archive invalidates the marker. Keep the archive
and marker with that exact build for a private Forge setup or repair. The
installer independently verifies the archive and reader and extracts fresh
files. The marker is a local selection flag, never a signature or source of
executable paths. Omit it to exclude a trial from a new install.

Before promotion, use a separate client to verify actual joins, map selection,
player limits and multiplayer behavior on a clean installation under the
service account. Confirm persistence after reboot where applicable. A listener
alone cannot verify gameplay. Keep these profiles out of default installs
until those checks and the distribution review pass.
