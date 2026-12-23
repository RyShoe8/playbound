# PlayBound Self-Hosted private pilot

## Ubuntu game files

Forge maintenance and Orbit setup install Unreal Tournament from the LinuxGSM server package and the pinned OldUnreal amd64 patch. It runs Deck 16 on UDP 27770 and answers game queries on UDP 27771. Master server announcements and web admin are disabled.

Battlefield 1942 runs Berlin in Conquest on UDP 14567 with local hosting and direct IP joins. The server requires the 32-bit Ubuntu libraries installed by the setup script. Player counts are unavailable in this mode.

RVGL Online runs on UDP 2310 in a private virtual display. Open **View host lobby** on the running machine to choose a language, configure the race and start it. The panel requests a window preview only when you open, refresh or control the lobby. No host desktop is required.

For the games below, copy only the original data from your licensed installation onto each Ubuntu host, then run Forge maintenance. The installer verifies each file before activating the server. The engine is installed separately. Original game assets are never bundled with the agent.

| Game | Files | Host directory |
| --- | --- | --- |
| Arma Cold War Assault Remastered | Original 3.05 Remastered folder, including PoseidonServer and MPMissions. The installer adds CSLA II and FDF from the pinned workshop downloads. | `/opt/playbound-import/Remastered` |
| Deus Ex GOTY with HX Co-op | Clean 1.112fm install. Setup adds HX and starts Liberty Island with eight slots. | `/opt/playbound-import/Deus Ex` |
| Soldier of Fortune Platinum | Original 1.07f install including SoF.exe, engine DLLs and base. The original game and openMERC run separately. | `/opt/playbound-import/sof` |
| Soldier of Fortune Platinum (openMERC only) | pak0.pak through pak3.pak and gs.pak from base | `/opt/playbound-import/sof/base` |
| Jedi Outcast | assets0.pk3, assets1.pk3, assets2.pk3 and assets5.pk3 from GameData/base | `/opt/playbound-import/jedi-outcast/base` |
| Medal of Honor Allied Assault | Pak0.pk3 through Pak6.pk3 from main | `/opt/playbound-import/openmohaa/main` |

### Additional Ubuntu servers

- **Trackmania** runs in LAN mode on port 23520. The installer includes all 25 training tracks. There is no public Nadeo listing. The XML-RPC console stays local.
- **TripleA** includes its Java runtime and World War II Classic. Starting it connects to the public TripleA lobby. Allow inbound TCP 3303. Each room keeps its lobby name across restarts.

For the three packages below, place the files under `/opt/playbound-import/` on the Ubuntu machine and run Forge maintenance. Only clean, reviewed versions are accepted. The installer verifies the files before switching versions. Keep Steam credentials off the machine.

| Game | What to provide | First launch |
| --- | --- | --- |
| Open Fortress | `open_fortress.7z` or a reviewed `open-fortress/` runtime | SteamCMD installs TF2 assets. The server loads dm_2fort on UDP 27150. |
| GoldenEye: Source | `GoldenEye_Source_v5.0.6_full_server_windows.7z` or a reviewed `goldeneye-source/` runtime | Wine prepares the server and loads ge_archives on UDP 27120. |
| Arma 3 | Clean Linux server files from Steam tool 233780 in `arma-3/` | Stratis co-op waits for a player. The server uses UDP 2402 and the query uses UDP 2403. Workshop mods are excluded. |

The two archives need the corresponding Source SDK from SteamCMD. A reviewed runtime already includes that SDK. These rooms have no join password. Restrict network access to the intended players.

## This PC

The desktop test shortcut launches Electron with scripts/local-host-pilot.cjs. It opens My servers in a separate development profile. The installed launcher retains its protocol registration. Requires Node, the launcher and platform development dependencies, a cached MongoDB 8.2.11 test binary, WSL2 x64 and D: storage. The launcher installs a checksum-pinned Ubuntu 24.04 image in PlayBound-Test-Host and the distro OpenArena server. Game traffic uses UDP 27960 on the WSL NAT address. Do not forward ports or publish this instance.

A child process runs platform/scripts/self-hosted-pilot.ts over private IPC using an authenticated disposable loopback MongoDB and synthetic owner. It grants one test seat and creates real Party records in that disposable database only. The test party sends no invitations, reserves no managed slots and ends with this test session. No local enrollment credentials or logs go to the website. Sign-in and normal game downloads in the development launcher still use ordinary PlayBound APIs.

The unprivileged Linux service owns the room, persists running maps and listens on a private socket. The pilot checks its live UDP response, not just the PID. Closing the launcher drops the disposable control session. OpenArena continues in WSL while the computer is on. A Windows shutdown stops the VM. Opening the pilot starts WSL and systemd restores the saved running room. Stop explicitly to clear the saved running state. Disconnect leaves the game up. Repair restarts the agent. Uninstall agent requires stopped rooms and keeps the distro, identity, installed game and saves.

## Local verification

- From platform run Vitest on src/lib/selfHosted. Set PLAYBOUND_LOCAL_TEST=1 only for the installed pilot to use the Linux connector on a live status request. The default integration test uses simulated report data. Site and admin authentication are stubbed in the route tests, with real scoped database queries.
- From launcher run node --test services/selfHosted/remote.test.js services/workspaceApi.test.js. These tests never run SSH.
- With a running idle local server and PLAYBOUND_LOCAL_TEST=1 run Playwright on scripts/smoke/local-host.spec.js. This changes maps and restarts the test game. The overlay calls use the real preload and IPC handlers. Add PLAYBOUND_TEST_REINSTALL=1 to stop the idle room, uninstall the agent, and exercise Install and start from My servers. Test the actual Ctrl+P display separately with a game open.
- With no people connected, node scripts/local-host-maintenance.mjs --test-idle-instance exercises replay, repair, uninstall/reinstall, retained files and agent rollback. It restores the starting map. The test deliberately stages a failing binary in the isolated instance.

## Next gate — external VM, not enabled

The remote adapter targets one explicitly preauthorized VM for private testing. Broad cloud-provider authorization and machine selection are later phases. No public purchase or customer enrollment is enabled by these changes.

1. Deploy the reviewed platform changes for the private pilot. The three API surfaces and the admin grant section require SELF_HOSTED_PRIVATE_TEST=1 on the site. Keep this disabled until the VM test. Only grant a dedicated test account access from Admin → Hosting → Subscriptions. Do not reuse managed slot grants.
2. Request a clean, disposable Ubuntu 24.04 x86-64 VM on Rogly with systemd, sudo, a snapshot and a reachable IPv4 address. Allow outbound HTTPS and Ubuntu repositories. Restrict UDP 27960 to the testers during this test. Do not open a management port. The game is unlisted, not password protected.
3. Configure a trusted local OpenSSH alias and host key for the fresh VM with key authentication and noninteractive sudo. Test profile only. Set PLAYBOUND_PILOT_SSH_ALIAS and PLAYBOUND_PILOT_GAME_IP locally and launch scripts/local-host-pilot.cjs with --private-vps. Sign in as the granted account. Never paste SSH credentials into the launcher. Without this switch the desktop shortcut uses WSL only.
4. Click Connect VPS and start OpenArena once. Check machine registration, game query, Join from another connection, party endpoint and Ctrl+P. Test closing the launcher, powering off the owner PC, provider reboot, gateway outage, reconnect, cancellation and token revocation. Check actual packet reachability separately from agent status. The agent only calls the PlayBound HTTPS endpoint and the local Unix socket. The launcher never supplies raw console commands.
5. Stop the game before disconnecting if it should not remain running. Revoke the test machine and grant, turn off the private flag and restore the disposable VM snapshot when finished. No automatic provider deletion or billing operations.

Remote logs, public listings, unattended cloud provisioning, more games, grants for delegated operators, private game authentication and Stripe activation remain outside the local pilot.
