# Hosting integration and release checks

This checkout contains the implementation work for [the rollout](hosting-product-rollout.md). Keep existing Arena sites and paid servers available throughout the pilot. Do not use a catalog wave or bulk-edit accounts to enable these changes.

## Forge and Orbit checks in admin

Open **Admin → Hosting → Arena → Games → Forge & Orbit** for the exact edition, package path, current Arena reading and machine test history. The roster includes private profiles even when Arena has no subscription assignment. A passed clean-room check covers the local installer and controls. It grants no enrollment or sales access and does not verify a remote Orbit join. Prepared hosts must independently qualify each installed game. The signed service flag requires a release pin matching the current Windows profiles and embedded package manifests. It does not establish availability on the mirror.

1. After editing an agent or package, run `node launcher/scripts/sync-host-games.cjs`, `node launcher/scripts/prepare-forge-ubuntu.cjs` and `node self-hosted/ci/machine-builds.cjs`. The last command refreshes build fingerprints. Commit the matching outputs together. A changed build shows prior evidence as stale.
2. With hosted runner minutes authorized, open the manual qualification workflow and select the full room checks. Each image produces a separate report restricted to exact game IDs and outcomes. A missing package is distinct from a failed lifecycle. An unsafe room stops the run. Later games stay untested.
3. Run `node self-hosted/ci/qualification.cjs RUN_ID` with GitHub CLI access to the repository. The importer accepts only completed manual runs on main with matching agent fingerprints, checks each attempt and rejects unexpected games. Failed runs can supply partial results so failures stay visible. Review and commit `platform/src/lib/selfHosted/machineChecks.json` to publish the read-only evidence. No credentials, machine identifiers, customer data or game logs belong in that file.

## Local server regression

Ubuntu includes BombSquad 1.8.11 as an unlisted eight-player lobby with authenticated clients. It needs network access to finish startup. Local checks passed with networking enabled. A loopback-only check cannot confirm readiness.

For Quake II Original, place your GOG Original `baseq2/pak0.pak`, `pak1.pak` and `pak2.pak` in `/opt/playbound-import/quake2/baseq2/` on the Ubuntu host and run maintenance. The installer verifies all three files before enabling the server. It uses Yamagi 8.30 and protocol 34 on UDP 27986 with 16 slots on The Edge. Use the Original client. Enhanced multiplayer uses a different protocol.

All 39 standard Windows configurations have local lifecycle checks. A local pass does not verify a fresh Windows Server machine or an external connection.

The standard installer catalog contains **65 Ubuntu configurations across 59 games** and **39 Windows configurations across 34 games**. These cover 61 and 35 of the 77 distinct Arena recipes respectively. Both systems also support Battlefield 1943 Reborn when the owner provides Xbox 360 files and the host reports the prepared edition. See the [Windows import instructions](../self-hosted/windows/README.md#battlefield-1943-reborn). The original game is excluded. DDNet has its own Arena recipe under Teeworlds. Five OpenRA configurations share one Arena recipe. The machine must report the installed package before offering a room.

Windows lifecycle tests also covered Hurry Curry! 3.1.2, Hypersomnia, Freeciv 3.2.7 and OpenTTD 16.0. The two simulations save on controlled shutdown. The tests backed up, restored and restarted both, and changed maps on Hypersomnia. A clean service installation and off-host connections still need verification.

The Windows pilot adds YSoccer, Mindustry, Luanti with Minetest Game, OpenRCT2, RimWorld Together and SuperTuxKart. All six Windows game packages ran together on an isolated Linux host using Wine. The .NET test harness used Linux socket inspection and a Wine launch adapter. The test exercised restart, stop, four world snapshots, SuperTuxKart settings restore and a rejected corrupt package update. The Windows service compiled separately. Test native socket ownership, service installation, reboot, shutdown, launcher pairing, LAN discovery and external play on real Windows before release.

Separate Wine runs checked the three Warzone 2100 maps, three Unvanquished maps and eight Red Eclipse maps. Warzone accepted IPv4 loopback connections. The other two servers answered engine queries. TES3MP created a world, restarted, backed up, restored and started again with the configured limit. The Windows PID and dual-stack listener parser has separate offline tests. OpenSpades generated both maps and passed restart and settings recovery. Veloren generated a world, stopped gracefully, restored its database and reopened with the changed player limit.

Native Windows tests passed for AssaultCube, SRB2Kart and Space Station 14. AssaultCube and SRB2Kart require 32-bit application support. Space Station 14 returned its expected build, authentication mode and player limit, then restored the preferences database. A client connection and a fresh service installation remain separate checks. Of 77 Arena recipes, 42 have no standard Windows package, including owner-prepared Reborn.

Windows also passed private room tests for BombSquad and Freedoom with Zandronum. ET: Legacy 2.86.2 x64 answered the local game query with the requested map and player limit on Oasis, Battery, Gold Rush, Radar and Rail Gun. Fuel Dump repeatedly crashed on initialisation so it is excluded from Windows choices. Ubuntu retains its own configuration.

Seven [Windows profiles](../self-hosted/windows/README.md#isolated-windows-trials) passed local lifecycle tests on Windows x64. These include BZFlag, Hedgewars, The Battle for Wesnoth, 0 A.D., Xonotic, Terraria and FlightGear. Tests included two-way simulated FlightGear positions, the configured maps for 0 A.D. and Xonotic, and a Terraria world backup and restore. The source catalog includes these profiles. The signed service still needs a release and clean-machine validation. Local tests do not populate hosted runner evidence.

The other **18 Arena recipes** now have [optional local runtime integrations](forge-private-runtimes.md). They require a prepared customer host, installation-specific qualification and explicit enrollment. That brings the code mappings to 77 of 77 recipes. These 18 remain outside the stock installer and have no real-engine acceptance from this run.

The private bundle includes a first-install tool and per-game readiness checks. TripleA passed a real publisher download, archive extraction and server JAR checksum check. Public lobby hosting still requires permission and matching maps. An isolated control test revoked approval during a running UDP fixture, rejected restart and confirmed shutdown. This test covers the controller only.

Run `node launcher/scripts/hosting-coverage.mjs` to generate a CSV of every Arena recipe, alias and matching machine configuration. The optional `--staged DIRECTORY` checks locally staged packages under `DIRECTORY/<installation key>/` for the required files. This is a read-only inventory. It does not download or run the files, grant an entitlement or enable a room. Run `node --test launcher/scripts/hosting-coverage.test.mjs` to check the mappings.

Space Station 14 v2026.07.27.1 and its private .NET 10.0.16 runtime passed isolated Linux configuration, restart, backup, restore and shutdown tests. Two rooms opened on 1212 and 1213 with separate limits of five and six. The second stayed online after stopping the first. Each room requires both UDP for play and TCP for launcher metadata. Readiness checks the configured capacity, authenticated launcher metadata and live player count. The snapshot preserves server records and preferences, not an active round. Test the client content download, player sign-in and remote join before release.

RimWorld Together 26.8.31.1 and OpenRCT2 0.5.8 ran together in an isolated Linux loopback test with the pinned server archives. Both editions passed configuration, startup, restart, shutdown, backup, restore and reopening. OpenRCT2 starts with Electric Fields by BIGAL from the bundled title sequence. Wait for a confirmed park save before taking a snapshot. RimWorld Together keeps each room’s server data separate and disables automatic port forwarding, telemetry and public listing. Players still need their own colony saves. Verify matching clients and external joins before release.

TripleA requires a lobby hosting request before it can serve a game. The isolated test could not verify that step. The available BombSquad developer build is a debug release. Freedoom’s supported edition needs the Zandronum server. Keep these games unavailable on customer machines until their compatible release packages and hosting flows pass qualification.

A separate Linux loopback run exercised all seven additions together with extracted Ubuntu 24.04 packages for 0 A.D. and Warzone 2100, the installed Python wheels for OpenSpades, and the pinned TES3MP, Veloren, Unvanquished and SRB2Kart releases. The test covered player-limit configuration, each offered map, restart, backup, restore, simultaneous operation and shutdown. It used temporary install paths and a local SRB2Kart build. It did not exercise apt provisioning on a clean machine, the systemd memory limit or remote player connections.

* 0 A.D. has one fixed host port. Veloren also allows one room, with the adjacent port reserved for the local management interface. Veloren account verification stays enabled.
* TES3MP requires matching Morrowind, Tribunal and Bloodmoon files on each client. The host package contains the multiplayer server. Stop TES3MP and Veloren before saving or restoring a snapshot.
* Unvanquished checks the live map and capacity over UDP. OpenSpades and SRB2Kart wait for their map load messages. Warzone uses direct IP with automatic port mapping off.
* The offline Orbit preview checks per-game guest rules and rejects unavailable packages. Keep provider and clean-machine qualification separate.

### Earlier regression runs

Local verification on Ubuntu 24.04 under WSL used an isolated loopback network and extracted package fixtures. That run covered 27 configurations across 22 games. The first 21 configurations ran together. A separate run covered FlightGear, Terraria, Factorio, Hypersomnia, Red Eclipse and Xonotic together. The offline test disables Factorio account verification only in its temporary settings. Validate an authenticated connection before release. Terraria creates a small Classic world on first start. FlightGear uses the gameplay port only. Red Eclipse reserves the adjacent query port and supports one room. The download fixture also rejected a corrupt YSoccer package without preventing Mindustry and Wesnoth installation. That earlier Windows test covered 10 configurations across five games. OpenArena, Teeworlds and DDNet ran together on loopback with separate settings. In another run all seven OpenRA-based servers held their own TCP listeners together. After terminating and restarting the agent, the active OpenRA lobby recovered and a deliberately stopped lobby stayed stopped. Keep platform selection capability-based. This run did not exercise a fresh system install, an external client, billing or provider provisioning.

Run `python3 -B launcher/scripts/check-ubuntu-rooms.py` as an unprivileged account with the Ubuntu server packages installed in a disposable network namespace with loopback up and no external interfaces. For a subset, repeat `--game` for each included game or edition. Omit the flags to require every configured game. It runs each game in room two where supported, switches configured maps, restarts, backs up and restores, then checks they can run together. This does not verify a remote game client, release signing, or cloud deployment. Check protocol compatibility before release, particularly Freeciv 3.1 and OpenTTD 13.4 on Ubuntu 24.04.

## Where to check

| Surface | How to exercise it | Boundary |
| --- | --- | --- |
| Hosting and My Servers on web and launcher | Choose two games and their player counts. Switch between concurrent and alternating play. Save the mix and resume from the same account on the other device. | One saved draft per account, expires after 30 minutes. Restoring recomputes suggestions. Checkout and server creation remain authoritative. |
| Admin Hosting → Games → Review hardware estimates | Select an existing measured server profile and OS. Enter measurements for a single game process, including startup and update space. Give the source and tested player count. | Reviews apply across plans. Restore automatic estimates to remove a review. The latest ten revisions per OS are kept. A server version, calibration change or 90 days invalidates a review. This never changes placement budgets. |
| Admin integrations → Hosting | Compare eligible games, edition choices, plans, generated URLs and sitemap entries. | Inspect the live database before making coverage claims. A guide may remain available when sales are closed. |
| Forge and Orbit in My Servers | Review machine slots, last contact, available memory and disk where reported, eligible games, room and actions. Pick the server in the launcher for Ctrl+P. | Disconnect revokes control. It does not uninstall programs, delete data, cancel a subscription or terminate a cloud instance. |
| Ubuntu Forge | Use Connect an Ubuntu server. Choose a saved SSH host and confirm. | Clean Ubuntu 24.04 x64, trusted SSH key, configured OpenSSH alias, noninteractive sudo and at least 20 GiB free. The installer lists all packages from the agent catalog. Check the connected machine’s reported games after setup. Optional package failures must leave other games usable. No automatic public firewall changes. |
| Windows Forge | Use the native service on the local PC. Verify OpenArena, Teeworlds and DDNet separately and together. Run strategy.test.cjs for the seven OpenRA-based lobbies. Teeworlds uses UDP 8303 and DDNet uses UDP 28460. Changing maps restarts just the selected room. Run the opt-in teeworlds.test.cjs against a temporary agent build with PB_TEST_DLL and DOTNET_ROOT. | Requires an approved signed Windows x64 service pinned by the release process. An empty forgeRelease.json intentionally disables the packaged installation path. |
| Orbit | Use the offline Lightsail preview for tests. My Servers also has guided IAM Identity Center browser sign-in for eligible accounts. | The guided path needs an AWS access portal and an assigned role. Temporary credentials stay in the main process. The AWS CLI remains confined to the developer pilot. Real provisioning has not been qualified. |

## Installation and management checks

* On the web, Open My Servers in PlayBound requests navigation only. Sign in to the same account in the launcher. The link cannot approve installation or enroll a machine.
* For Ubuntu without an SSH alias, open Advanced on the web. Download the installer using the 15-minute link, compare its SHA-256 checksum, then run the displayed command on the destination. Request the five-minute code only after setup. The code goes into a hidden prompt. The download has no account credential. The website requires NEXTAUTH_SECRET for link signing. Run `node launcher/scripts/prepare-forge-ubuntu.cjs` whenever Ubuntu provisioning changes. The parity test checks the generated payload.
* Test repeated pairing after a lost response. Only the same credential and consumed code with explicit recovery can retrieve the previous machine ID for two minutes. A different credential, expired recovery or disconnected machine must fail.
* On a previously paired Ubuntu Forge host, select Ubuntu maintenance from the launcher. Update checks the original machine identity, preserves settings and rolls back on startup failure. Stop every room before uninstall. Uninstall removes the PlayBound services and connection, retaining Ubuntu packages, service users and room settings. Verify the seat has been released. Orbit instances are excluded.
* On Windows, repair uses the approved service package. Verify a stopped service, wrong owner, active game and retained settings after uninstall. Verify reboot and disconnection separately.
* For Orbit Ubuntu, publish the immutable file generated by `node launcher/scripts/prepare-forge-ubuntu.cjs` before enabling deployment. Keep earlier released bundles available. The launcher checks the exact bytes before reserving a machine. The instance verifies the digest before running the installer.
* For Terraria 1.4.6.2 check Join via IP with the separate port. For Factorio 2.1.25 check a verified account on a base-only client. In both games stop, back up, change the world, stop again and restore. Check that each save is independent of other rooms. For FlightGear use UDP only. For Hypersomnia 4.5.0, Xonotic 0.8.6 and Red Eclipse 2.0.0 check the actual map after changing it, then reconnect through the party invitation.
* For OpenRA and derivatives, verify the matching client build for each mod. Larger map catalogs may take more than 30 seconds to load. Check that joins remain unavailable until the TCP listener opens. YSoccer and Wesnoth also use in-game lobbies. For Mindustry verify the restored survival world after restarting.
* Check status for the selected game and room on both clients. Test changing a stopped room’s player limit, saving and restoring a local map and limit snapshot, and switching games. For Luanti use UDP 30000–30009. Stop the server before a local world backup or restore. Check world and player data, room isolation and recovery after an interrupted restore. Limits remain separate. Snapshots live on the machine and do not survive deletion of its volume. Select the room in the launcher to repeat the controls through Ctrl+P. Check Ubuntu OpenArena player removal, including a stale player handle after a slot changes occupants. The roster does not include IP addresses.
* In the planner, check connected machines. Verify stale reports disappear and selected reports fill only reported resources. CPU headroom is a sample. Confirm networking and workload headroom independently.
* Start a friends party from a recent successful room check. Verify the correct game, host, port and capacity. Forge uses the observed public IPv4 address and may require router forwarding. A friends party does not restrict raw network connections. Confirm LAN, WAN and NAT behavior with independent clients.
* On a new Orbit Ubuntu instance, use Game access for friends to inspect or edit individual IPv4 addresses per UDP port. The launcher confirms the change and reads back the provider configuration. Rules remain until explicitly removed. Test cancellation, stale revisions, modified rules and unauthorized accounts. Windows and imported instances are excluded from this workflow.

## Memory on Forge and Orbit

The Ubuntu service may use 85% of the machine's memory for all standard rooms together. The rest stays free for the system. The limit follows the machine, so a larger PC or cloud plan allows larger games. The planner keeps 20% of capacity in reserve, which fits under this limit. If a room exceeds the limit, Linux ends a process in the service. The other rooms keep running unless it ends the PlayBound agent. Ubuntu maintenance updates Forge machines that still have the old 3 GB limit and keeps any other value. Orbit instances have no in-place maintenance. Orbit offers every compatible Lightsail plan with at least 4 GB.

## Steam games on Forge and Orbit

Valheim, Palworld, Rust, Project Zomboid, 7 Days to Die, Satisfactory, Team Fortress 2, Counter-Strike: Source, Core Keeper, Necesse, ARK: Survival Evolved, Barotrauma, Team Fortress 2 Classified, Fistful of Frags, No More Room in Hell, Enshrouded, ARK: Survival Ascended, Alien Swarm: Reactive Drop, Renegade X, Firestorm, Counter-Strike 2, Unturned, Don’t Starve Together, Unfortunate Spacemen and ANEURISM IV are standard Ubuntu games. The installer adds Ubuntu's `steamcmd` package, a virtual display for Core Keeper and the 32-bit libraries for Counter-Strike: Source and No More Room in Hell. Two of those libraries come from Ubuntu 22.04. A machine without them still offers the other games. Its consent text names the Steam Subscriber Agreement.

* The first start downloads the server into `/var/lib/playbound/steam`. Later starts check for an update first, because Steam clients refuse servers on another build. If Steam is unreachable, a complete installed copy still starts. An interrupted update never starts.
* My Servers shows the download and can cancel it. A canceled or failed download resumes on the next start.
* A machine offers a game only with enough memory: 2 GB for Necesse, Barotrauma, Unturned, Don’t Starve Together and the six Source games, 4 GB for Valheim, Project Zomboid, Core Keeper, Firestorm, Counter-Strike 2 and Unfortunate Spacemen, 6 GB for Rust and 7 Days to Die, 8 GB for Palworld, Satisfactory, ARK: Survival Evolved, Enshrouded, Renegade X and ANEURISM IV, 16 GB for ARK: Survival Ascended. The disk allowances in `games.json` are planning estimates, not measured sizes.
* Each game has one server per machine. All but the six Source games, Counter-Strike 2, Unfortunate Spacemen, Renegade X and Firestorm keep one world. Backup and restore cover the world and the settings files in it. PlayBound rewrites only the name, ports, player limit and remote access settings, so other edits stay.
* Valheim, Core Keeper, Enshrouded and both ARK games use a join password. PlayBound creates one and shows it to the owner while the server is online. Valheim always allows 10 players.
* The first person to connect to a new Satisfactory server becomes its administrator. PlayBound claims it during a first run that only this machine can reach, then restarts it for players and shows the owner an admin password. The owner creates or loads the world from Server Manager in the game. The server has no world to back up until then. The admin password goes only to people who manage the machine.
* A map change restarts the server.
* Team Fortress 2 Classified also downloads Team Fortress 2 and shares that copy with it. A copy in use by a running server is not updated.
* Barotrauma has no host in its lobby. Players vote, and the round starts when they are ready. An owner can change this in `serversettings.xml` in the world folder.
* Enshrouded, ARK: Survival Ascended, Reactive Drop, Unfortunate Spacemen, Renegade X and Firestorm have no Linux server. They run through Ubuntu's Wine 9 packages, which the installer adds. Each room keeps its own Windows folder of about 1.6 GB, prepared on its first start. A machine without Wine still offers the other games.
* Renegade X and Firestorm come from Totem Arts. Each start follows the publisher's current release and checks every downloaded file against its manifest. The first start also fetches Wine Mono 8.1.0 from GitHub. Renegade X needs three DirectX libraries from Microsoft's NuGet package, because Wine's shader compiler cannot build its materials. A rental keeps its own pinned release and does not use this path.
* Wine starts helper programs outside the room's process group. They hold about 500 MB and outlive the game, so PlayBound ends every process that uses the room's Windows folder after a stop and before a start.
* Stopping waits for the game to save. A save that outlasts one request shows as stopping. A game that hangs for three minutes after the request is closed.

`test_steam.py` covers this lifecycle with a stand-in SteamCMD, stand-in Wine, a local stand-in for the Totem Arts servers and stand-in engines. On December 22, 2026, the real Renegade X and Firestorm servers also ran on Ubuntu 24.04 with this agent. They downloaded, started, changed maps, restarted and stopped. No player joined. The real downloads and engines need the clean machine check below before release.

### Games that need the owner's key

Counter-Strike 2, Unturned, Unfortunate Spacemen and ANEURISM IV need a Steam game server token. Don’t Starve Together needs a Klei token. The `steam.key` block of each game in `games.json` holds the instructions, the link and the expected format. My Servers shows them before the first start and hides Start until a key is saved.

* The agent makes a 2048-bit RSA key pair on its machine and reports the public half with its capabilities. My Servers locks the owner's key with it (RSA-OAEP, SHA-256) before sending. The PlayBound gateway and its 24-hour job record only hold the locked form. A game is offered only after the machine has reported its public key.
* The machine checks the format and stores the key in the room folder with mode 0600. The connector reports only `missing` or `saved`. Room logs never include it. Counter-Strike 2, Unfortunate Spacemen and ANEURISM IV accept their token only as a launch argument, so other accounts on that machine could read it while the game runs.
* World backups for Unturned and Don’t Starve Together stay on the machine and include the key, because both games read it from their world folder.
* Klei and ANEURISM IV report a refused key in the log. PlayBound then stops the server and asks for a new one. The other games keep running with a refused token, and players cannot connect.
* ANEURISM IV always uses UDP 27015 and 27016 on the machine and needs no open ports. It cannot run next to Team Fortress 2.
* Windows imports of Unturned, Don’t Starve Together and Unfortunate Spacemen stay LAN only and need no key.

`test_steam.py` checks these games with stand-in engines and made-up keys. No real key, publisher login or player connection has been tested.

## Orbit recovery

* My Servers → Orbit shows saved deployment records by owner, independently of machine seats. A second launcher can reopen a record and reauthorize with the original AWS account. Allow an IAM Identity Center role to read regions, instances, bundles, blueprints and instance port states. Creation, tags, setting the initial public ports and deletion require separate permissions. Review the role with the provider before a real test. Never enter an AWS secret key into PlayBound.
* The launcher checks the selected account, tag, instance name, image, bundle and saved ARN before managing an Orbit-created instance. An imported machine is identified by provider ARN and address and only offers disconnect. A changed server needs manual review. Verify a pending order in Lightsail before attempting another purchase.
* The website shows the last recorded deployment stage. The admin hosting panel flags disconnected deployments, setup taking over 30 minutes and stale connected machines. These are recovery indicators, not provider billing data. Refresh the deployment from the launcher before closing an incident.
* A new Windows instance initially restricts game ports to the owner’s IPv4. The current per-game TCP and UDP rules come from [the Windows package manifest](../launcher/services/selfHosted/windowsServers.js) and [port policy](../launcher/services/selfHosted/gamePorts.js). Guest rule editing remains Ubuntu only. A new Ubuntu instance initially permits UDP 27960 from the owner's public IPv4 only. After selecting the deployment and reconnecting AWS, choose the server and use Check connection to verify its active room, current provider IP and UDP rule. OpenArena and Teeworlds also require a matching game response from this PC. Luanti, DDNet, Freeciv, BZFlag and OpenTTD report listener and firewall status. Hedgewars uses TCP 46631–46640 for lobbies with match settings in the game. Freeciv needs TCP 5556–5565, BZFlag needs both protocols on 5155–5164 and OpenTTD needs both on 3979–3988. DDNet uses UDP 28460–28469 independently of Teeworlds. Only grant access to the individual port selected for a room. The Join game button uses the authenticated machine address and confirmed room port. Check the game and network independently. In a friends party created from the Orbit room, test requesting and withdrawing access on web and launcher. Review in Orbit → Game access for friends → View access. Requests expire after ten minutes. Approved IPv4 rules remain until removed. Confirm a former member is excluded and only the owner can review. Other game ports remain closed by default. Avoid changing existing imported firewall rules.
* For cancellation first back up any local worlds. Delete a newly provisioned instance through Orbit, refresh until AWS confirms removal, and verify remaining provider resources independently. For imports, the owner manages the server through AWS. Disconnecting a seat or ending a license leaves cloud billing in place.

## Operating switches

* Enable SELF_HOSTED_MANAGEMENT for ongoing access. Keep it enabled for current customers. The private test flag also enables management.
* SELF_HOSTED_FORGE controls new Forge tokens. SELF_HOSTED_LIGHTSAIL controls new cloud reservations. Disable enrollment independently to pause growth. Already issued short-lived grants can complete. Leave management running for disconnect and recovery.
* SELF_HOSTED_SALES controls new software checkouts independently of existing billing. Keep it off during qualification. Never enable public checkout just because a test passed.
* SELF_HOSTED_BILLING selects sandbox or live. The sandbox requires a nonproduction environment, SELF_HOSTED_PRIVATE_TEST and a matching test key. Live requires Vercel production, management and a matching live key. Both use the webhook secret and six distinct recurring prices named STRIPE_SOFTWARE_{1,3,10}_{MONTH,YEAR}_PRICE_ID. Review the software portal configuration before enabling changes. Keep test and production databases separate.
* The annual prices for 1, 3 and 10 machines are $35, $70 and $175. The corresponding monthly prices are $4.99, $9.99 and $24.99. Provider invoices, network fees, storage and electricity are separate.

## Offline coverage

* The launcher tests simulate the AWS access portal, device polling, permission and account selection, stale state, price changes during confirmation, lost replies, disconnection and deletion. The game response test uses a fake UDP socket. The launcher smoke test exercises the guided sign-in interface with fake IPC handlers.
* The platform tests use a temporary MongoDB instance for deployment ownership, revision checks, recovery while new sales are closed and private account access. The web rendering fixture checks edition-specific pricing, maximum offered slots, idle behavior, backup status and map controls. No fixture demonstrates a live purchase, Windows signature, successful third-party sign-in or real ISP reachability.

## Inspecting prepared hosts in admin

In the admin hosting catalog, expand **Forge & Orbit**. Under Ubuntu, open **Package details** for the installation folder, Steam app ID or reviewed publisher archive when available, required companion files and game-specific checks.

Use **Open reports** to inspect one of these sources at a time.

* Choose desktop SteamCMD batch reports to identify successful Linux downloads and failed depots.
* Choose staging `report.json` files to review package checks and missing game data.
* On a prepared host, run `sudo -u playbound /usr/bin/node /opt/playbound-host/agent/forgeRuntime.js --report > host-report.json`. Open the resulting file to review that machine’s local qualifications and approvals.

Select multiple files together only for distinct games from the same stage and machine. Use **Needs attention** to filter the snapshot, or **Clear** to return to the full catalog. The viewer processes up to 512 KB in browser memory. Reports are unverified snapshots and cannot authorize launches or change test results. Recheck the current host before approving anything. See [private runtime setup](forge-private-runtimes.md) for installation and approval.

After changing installation requirements, run `node launcher/scripts/hosting-coverage.mjs --admin-catalog` to regenerate the admin reference from the hosting catalog. The hosting coverage test detects drift.

## Checking every standard room

Run these checks from the repository root without provisioning a machine.

```sh
node --test self-hosted/ci/rooms.test.cjs
python3 -B self-hosted/ci/connector_test.py
dotnet run --project self-hosted/ci/connector/Offline.csproj
```

The first command exercises Ubuntu command handling and real snapshot files with simulated game processes. It checks the Windows command sequence with simulated service replies. The connector checks use simulated gateways and the .NET check uses a local named pipe. These checks can catch protocol regressions before downloading any game packages.

For a clean installation check, the [manual workflow](../.github/workflows/self-hosted-qualification.yml) runs only on main with explicit approval to consume hosted minutes. Leave `all_rooms` off for the default OpenArena check. Enabling it tests the standard profiles from `games.json` on Ubuntu 24.04 (60 of the 65 standard configurations, without the five games that need an owner’s server key, plus Reborn and Quake II Original if owner files are present) and Windows Server 2022 and 2025 (39 configurations each). The extended checks allow up to 240 minutes for Ubuntu and 60 minutes per Windows image. Windows downloads the pinned service through the launcher and verifies the publisher, digest and embedded catalog before installation. Server 2022 checks a pilot upgrade and Server 2025 checks a fresh Forge install. Both run unpaired, including the default OpenArena check.

Each room must start, reach online status, restart and stop. The runner changes maps where choices exist and checks backup and restore for configurable rooms. It stops the run if it cannot verify the initial state or clean up a room. Review the job summary for each game, port, elapsed time, failure stage and count of untested rooms. A missing package fails its check. Investigate any interrupted job before counting it as coverage.

The 18 optional recipes require separate qualification on prepared hosts. Clean installations also leave signed distribution, external player connections, game ownership and paid cloud provisioning to the release checks below.

## Before public release

1. Reconcile this worktree with the current delivery branch. Verify actual database and sitemap coverage, region availability and disabled offers. Review each published guide for ownership, setup, maps and edition limitations.
2. Rehearse on clean machines. Test signed Windows installation and recovery, Ubuntu interrupted setup, host reboot, launcher exit, ownership changes, firewall and remote reachability. Qualify game and management features separately for each OS. Do not infer Forge compatibility from Arena.
3. Measure PlayBound overhead, busiest thread, peak load and available ports on reference systems. Planner placement is a conservative estimate. It does not measure CPU speed, check live network reachability or reserve capacity. Incomplete evidence must never initiate a cloud purchase.
4. Confirm guided cloud authorization and recovery across devices with the intended provider configuration. Verify account selection, least privileges, provider charges and complete teardown on an explicitly approved trial. Track outstanding provider resources separately from machine seats.
5. Validate checkout, price changes, limits, portal, cancellation, failed renewal and refunds with authorized provider accounts. Exercise rollback and recovery with management still on. Verify monitoring of stuck deployments and costs before opening sales.

Offline tests do not authorize signing, billing, provisioning, publication or deployment.
