# PlayBound integration checks, 30 December 2026 to 1 January 2027

The latest inbox export contains 67 checks across 56 games. 50 checks concern dedicated hosting. Each row below corresponds to one item in the export. The checks apply to the named edition only.

## Additional private checks on 1 January

The Windows Knockout City test used a one-player limit. The account authenticated with the local backend and disconnected. The server reported an unrecognized UPnP device. It logged no successful mapping and the router provided no mapping inventory. All test processes and listeners closed. No firewall access was granted.

The next ten games received [new evidence](../platform/game-host/tools/catalog-startup-smoke.md#additional-private-verification). Only Pirates, Vikings & Knights II demonstrated an occupied room recovering in this batch. An empty room, a bot or a database marker cannot establish a human join. None of these operator tests enables public hosting.

## 1 January retest

The newest export no longer lists the Pre-Fortress 2 party check. Its dedicated room still needs a client. The table tracks all 67 current items. Private tests leave every hosting restriction in place.

Windows SRB2 and Ring Racers reached isolated VPS servers through a tunnel. Their Linux clients also passed locally, as did Nazi Zombies, UT2004, Urban Terror and CS2D. Each run required an empty room, four consecutive readings of one player, and an empty room after departure. All six Linux trials released their reserved ports. A tunnel does not exercise public UDP or matchmaking.

A second pass tested clients through the managed registry. Cube 2, SRB2, Ring Racers, CS2D, Nazi Zombies, UT2004 and Urban Terror passed. In each case two rooms survived an agent restart, only the intended room counted the client, the count returned to zero and a replacement room reused the first port. These runs used a private network with no customer state.

Operation: Harsh Doorstop returned actual roster and capacity data after the check waited for the first reply. The first Arma 3 test reported a dependency warning before the mission started. The follow-up below checked actual mission loading. Dysterra still exited with 222 after supplying its custom world configuration under Wine.

The [retest instructions](../platform/game-host/tools/catalog-startup-smoke.md) cover the client checks and the common 32-bit runtime. The packaged libraries passed two fresh starts per game. No files from an installed commercial game were available to complete the outstanding Caesar IV, Cossacks, Motocross or Slipstream gameplay and save checks. Cossacks II is a different game.

### Recovery with a player connected

Ten games retained a player in one private managed room while a second room was replaced. The disposable agent restarted once before the player joined and again during the session. The occupied server kept its process, port, home and capacity. The other server stopped, released its port and a new room with a different capacity reused it. Counts cleared on departure.

| Private client | Verified games |
| --- | --- |
| Windows through SSH and Linux on loopback, tested separately | CS2D, Nazi Zombies: Portable, Sonic Robo Blast 2 |
| Windows through SSH | Dystopia, Sven Co-op, Zombie Panic! Source |
| Linux on loopback | Cube 2: Sauerbraten, Ring Racers, Unreal Tournament 2004, Urban Terror |

See [operator instructions](../platform/game-host/tools/catalog-startup-smoke.md#private-windows-client). The SSH session terminates inside the private test network. These checks do not validate public leases, customer provisioning, hosting rights or a production startup. Leave the corresponding inventory gates closed.

### Mission and roster follow-up

- **Arma 3** passed a fresh content check against all 991 files. The original staging folder contained only 767. The fresh installation loaded `characters_f.pbo` but still logged the warning before reading a mission. All five private starts matched the requested file and map. Each then returned three consecutive empty-room Steam replies with the expected limits. M01, M02 and M04 on Stratis used 4, 7 and 8 seats. M03 and Warlords on Altis used 6 and 10. Each server exited cleanly. The tests used disposable profiles and forced mission start without a human.
- **Warband** reported the requested six and ten seats in the Native console and confirmed that the public listing was off. Both tests released UDP 7240 on exit.
- **Wreckfest** started twice on Wine with six and ten seats requested. The console showed no players before the test and one bot afterward. Both runs released UDP 33540 and 27016 after the console exit command. Steam returned no count in either state.

## Earlier checks

- **Fourteen simultaneous room pairs** passed independent capacity, isolation and shutdown checks. Each server reported zero players. Nazi Zombies used 2 and 4 slots. The other games used 6 and 10. Both servers had to be running before a second query. The survivor had to respond again after its partner stopped. See [receipts](../platform/game-host/tools/catalog-room-results.json) and [test procedure](../platform/game-host/tools/catalog-startup-smoke.md).
- **Warband** passed private mission startup and clean shutdown at two requested capacities. **Bannerlord** loaded its multiplayer module and reached service discovery using the matching ASP.NET Core framework in an isolated copy.
- **Dysterra** exited with 222 under Wine. **Wreckfest** opened ports but returned no roster in two local queries and required a forced stop. Neither has a passing receipt.
- **Pre-Fortress 2** now uses the reviewed Source SDK 2013 mod profile. The catalog change has already been applied. Confirm the [publisher’s setup](https://prefortress.com/download/) and a party launch on a client with the profile before marking gameplay tested.
- **Save verification** covers six local layouts. Tests used temporary fixtures. Real gameplay and recovery are still required. There were no publisher credentials, live catalog edits, public listings, new rental permissions or releases involved in these checks.

## Inbox checklist

“Two rooms” means the isolated empty-room test passed. All other entries name the stage reached or the prerequisite. Every hosting rollout still requires authorization, real client connectivity and customer provisioning checks.

| Game | Integration | Stage | Remaining work |
| --- | --- | --- | --- |
| Arma 3 | Dedicated server | Client | All five base missions started and reported the expected capacities. Confirm remote play and compatible mod presets with an actual client. Cold War Rearmed III needs its six packages, keys, a separate mission and commercial authorization. |
| Caesar IV | Tested by PlayBound | Owned copy | Load a GOG 1.2 city from a restored .c4s file on Windows. Test the separate Apple silicon build on macOS 26 or later. |
| Cossacks Anthology | Cloud saves | Save check | Compare new saves in all three original folders and the separate HD copy. Check for VirtualStore redirects on an installed system. |
| Cossacks Anthology | Party | Two PCs | Keep invitations off until the original LAN lobby and skirmish pass between two machines. |
| Cossacks Anthology | LAN | Two PCs | Discover and finish a Back to War 1.35 skirmish between matching Windows builds. |
| Cossacks Anthology | Campaign verification | Replay | Obtain host replay evidence for both teams, human and bot IDs, winner and finish time. HD needs separate evidence. |
| Cossacks Anthology | Tested by PlayBound | Owned copy | Launch the original dmcr.exe and compare it with HD 0.1.0 on a compatible 1.35 install. |
| Cube 2: Sauerbraten | Dedicated server | Occupied recovery | Cube 2 protocol 260 kept the Linux client connected through test agent recovery and neighboring room replacement. Verify both protected game and query ports remotely. Keep LAN discovery private. |
| DayZ | Dedicated server | Licensed server | Stage DayZ Server tool 223350 from an entitled Steam account. Check ports and player counts. |
| Don't Starve Together | Dedicated server | Credential | Provision a private Klei cluster token for the test room, then repeat startup and join. |
| Dr. Robotnik's Ring Racers | Dedicated server | Occupied recovery | Ring Racers 2.4 kept the Linux driver on Robotnik Coaster across a test agent restart and neighboring room replacement. Windows joined separately over a tunnel. Verify direct UDP and race limits on a customer host. |
| Firestorm | Dedicated server | Permission | Keep player-selected servers available while commercial hosting permission remains unconfirmed. |
| Freelancer | Dedicated server | Licensed server | Supply FLServer, isolate character saves and verify human occupancy. |
| Grand Theft Auto V | Dedicated server | Permission | FiveM needs FXServer, an authorized Cfx.re key and commercial hosting approval. |
| Hytale | Dedicated server | Credential | Authorize an isolated server account and test the per-server sign-in workflow. |
| Knockout City | Dedicated server | Private login | Windows 10.0 build 13885734 authenticated a local test account on a password-protected server and disconnected. Verify an actual match and player counts. [Velan](https://store.steampowered.com/eula/2915930_eula_0) limits use to personal, non-commercial play. Rentals need separate permission. |
| MechWarrior: Living Legends | Dedicated server | Matched client | All 782 files matched 0.20.2 revision 26110801. Verify a connection, customer isolation and direct public access in a 6/12-slot test. |
| Minecraft | Dedicated server | Approval | Review customer availability for Java and Bedrock separately. Retain their separate world restore and rollback checks. |
| Motocross Madness 2 | Cloud saves | Save check | Compare rider profile changes across a Pro Circuit race on stock and RC1. Keep control.ctl local. OpenMCM2 has a different format. |
| Motocross Madness 2 | Party | Two PCs | Verify the original LAN race on two PCs before enabling invitations. The old Zone service is offline. |
| Motocross Madness 2 | LAN | Two PCs | Finish a race between matching stock installs. Verify RC1 separately. |
| Motocross Madness 2 | Campaign verification | Race result | Capture a National race result with stable rider identity, human and bot separation, and final standings. |
| Motocross Madness 2 | Tested by PlayBound | Owned copy | Launch an installed disc version, test RC1 on a duplicate and roll it back. |
| Mount & Blade II: Bannerlord | Dedicated server | Module loaded | The Linux starter now reaches TaleWorlds discovery offline. An authorized online test must verify authentication, actual listening port, join and roster. |
| Mount & Blade: Warband | Dedicated server | Room isolation | Warband 1.174 Native confirmed six and ten seats. Two missions under Wine shared port number 7240 in separate networks. The survivor kept its listener and both released UDP on exit. Verify a remote join, player counts and departure. |
| Neverwinter Nights: Enhanced Edition | Dedicated server | Agent crash | Beamdog 8193.37-17 kept two DockerDemo rooms and separate profiles intact through an abrupt agent stop. Supply a playable adventure with dependencies. Verify remote joins and persistent characters in separate vaults. |
| Operation: Harsh Doorstop | Dedicated server | Room isolation | Build 26092802 ran two simultaneous Argonne rooms in separate networks. RCON confirmed 0/6 twice and the survivor still reported 0/10 twice after its neighbor stopped. Verify occupied seats and Steam access rules. |
| Path of Titans | Dedicated server | Credential | Provision an owner-authorized Alderon host token, then test the server. |
| Project Reality: BF2 | Dedicated server | License | Obtain Project Reality server approval and its corresponding licensed files. |
| Puck | Dedicated server | Registration | Puck B1692 rejects duplicate IP and port registrations even for unlisted rooms. Two password-protected Steam rooms passed together using distinct TCP and UDP ports 30609 and 30610. Verify reported capacity, player counts and managed port allocation. |
| Quake III Arena | Dedicated server | Owned data | Supply baseq3/pak0.pk3 through pak8.pk3 from the patched game. Test q3dm and a player join. |
| Resonite | Dedicated server | Credential | The headless server requires a supporter code and a reviewed setup. |
| Return to Castle Wolfenstein | Dedicated server | Owned data | Supply the game's Main multiplayer PK3 files and test iortcw, player reporting and persisted settings. |
| s&box | Dedicated server | Client | Check Steam registration, the assigned game port and occupancy on Flatgrass. Other games need their own tests. |
| SCP: Secret Laboratory | Dedicated server | Terms | The Steam server stopped at publisher terms. An authorized operator must review them before activation. |
| Slipstream 5000 | Install & detection | Install check | The Windows GOG primary task and two config files passed fixtures. Validate the actual GOG shortcut, Mac and Linux installs, and Unity with owned data. |
| Slipstream 5000 | Cloud saves | Save check | Test a new championship save and reload in both DOSBox and Unity. Confirm write locations per platform. |
| Slipstream 5000 | Tested by PlayBound | Owned copy | Complete a race in each engine and verify two independent split-screen inputs. |
| Sonic Robo Blast 2 | Dedicated server | Occupied recovery | SRB2 2.2.15 matched all four archives. Windows and Linux players stayed in Greenflower Zone through a test agent restart and neighboring room replacement. The seat cleared on disconnect. Verify direct UDP and customer provisioning. |
| Star Wars Jedi Knight: Jedi Academy | Dedicated server | Owned data | Stage Jedi Academy assets0.pk3 through assets3.pk3 for OpenJK. Keep Jedi Outcast files separate. |
| STAR WARS™: Dark Forces Remaster | Dedicated server | Permission | For the co-op edition, confirm licensed data, hosting terms, mission start, and occupancy in isolation. |
| Starbound | Dedicated server | Licensed server | Steam tool 533830 rejected anonymous access. Stage an entitled server installation and verify a world and roster. |
| Stardew Valley | Dedicated server | Owned copy | Provide the licensed game and verify headless hosting and farm state. |
| Staxel | Dedicated server | Owned copy | The server ships with the game. Test a licensed instance and confirm lifecycle and counts. |
| Sven Co-op | Dedicated server | Occupied recovery | Windows 5.26 joined server 16648738 on svencoop1 through a private tunnel. Two rooms stayed isolated through test agent recovery and neighboring room replacement. Roster went from 0 to 1 to 0. Verify direct UDP and customer provisioning. |
| SWAT 4: Gold Edition | Dedicated server | Owned data | Supply licensed Windows game and server files. Check modes, map, slots and player query. |
| Unreal Tournament 2004 | Dedicated server | Occupied recovery | OldUnreal 3374-rc3 kept one Linux player on DM-Rankin through a test agent restart and neighboring room replacement. Allow a minute for disconnect reporting. Verify public access and hosting permission. |
| Urban Terror | Dedicated server | Occupied recovery | Urban Terror 4.3.4 counted a zero-ping client on ut4_casa through a test agent restart and neighboring room replacement. The seat cleared after exit. Verify a remote join and human count through protected public ports. |
| VALORANT | Campaign verification | Credential | Configure an authorized Riot production API key through secret management. Validate one completed match. |
| Wreckfest | Dedicated server | Room isolation | Build 17145474 ran two isolated Wine servers with a bot in each. The survivor retained both game and query ports and both servers exited cleanly. Steam queries returned no counts. Verify native Windows queries, capacity and human players. |
| Zombie Panic! Source | Dedicated server | Occupied recovery | Windows build 26335113 joined server 26335118 on zps_asylum through a private tunnel. Traffic continued through test agent recovery and neighboring room replacement. Roster went from 0 to 1 to 0. Verify direct UDP and customer provisioning. |
| BATTALION: Legacy | Dedicated server | Steam | Existing logs show Steam session creation failed after the local listener started. Verify registration and an actual game and query response. |
| BROKE PROTOCOL | Dedicated server | Room isolation | Linux 1.44.4 ran two whitelisted Default rooms on UDP 28600 in separate networks. The survivor kept its listener. Six and ten slots were requested. Verify reported capacity, master-server access and commercial hosting permission. |
| CS2D | Dedicated server | Occupied recovery | CS2D 1.0.1.8 p1 kept Windows and Linux players on de_dust2 through test agent recovery. The roster distinguished bots from humans and cleared the lost seat. Verify public UDP and customer provisioning. |
| Dysterra | Dedicated server | Runtime | Reproduced exit 222 on a fresh 64-bit Wine prefix with the shipped dedicated binary. Test native Windows and verify a world, port and roster. |
| Dystopia | Dedicated server | Occupied recovery | Windows build 27317821 joined server 27317830 on dys_broadcast through a private tunnel. Traffic continued through test agent recovery and neighboring room replacement. Roster went from 0 to 1 to 0. Verify direct UDP and customer provisioning. |
| Gradius Remake | Media | Media | Obtain permitted cover and gameplay captures specifically from the luisfae project. |
| Gradius Remake | Install & detection | Build | The upstream project has no published Windows release. Verify an authorized executable and matching install layout before configuring detection. |
| Nazi Zombies: Portable | Dedicated server | Occupied recovery | Vril a66caa3 kept Windows and Linux players on ndu through test agent recovery. Windows needed a separate UDP socket per player. Normal exit cleared the seat. Verify protected session ports and stale connections after abrupt loss. |
| No Love Lost | Dedicated server | Client | Confirm Steam registration, query port and a player in the session. |
| Nova-Life: Amboise | Dedicated server | Database restart | Linux 1.69 reopened the same trial database and retained a test marker across restart. Both boots reported 0/6. Peak memory was about 4.8 GiB with no players. Verify Steam, real player saves, joins and memory under load before sizing rooms. |
| Pirates, Vikings & Knights II | Dedicated server | Occupied recovery | Windows build 24661905 joined bt_island on 32-bit server 24661910. The roster went from zero to one and back. Traffic continued through agent restart and replacement of a separate room. Verify public port protection and customer provisioning. |
| Pre-Fortress 2 | Dedicated server | Agent crash | Two ctf_2fort rooms on 0.7.6 with the previous2021 SDK retained their profiles and limits after an abrupt agent stop. A replacement reused the released port. Verify a compatible player joining and leaving, then customer provisioning. |
| Project 5: Sightseer | Dedicated server | Licensed server | Stage an authorized P5SServer.exe after anonymous Steam access was denied. Check world startup, count and shutdown. |
| S.T.A.L.K.E.R.: Call of Pripyat | Dedicated server | Owned data | Stage matching Call of Pripyat data and patch. Verify its own multiplayer join. |
| S.T.A.L.K.E.R.: Shadow of Chernobyl | Dedicated server | Owned data | Stage matching Shadow of Chernobyl data and patch. Verify its multiplayer join separately. |
| Soldat | Dedicated server | Agent crash | Soldat 2.8.2 preserved separate rooms and bot counts after an abrupt agent stop. The Windows client exchanged UDP packets without a confirmed seat. Verify a player joining and leaving ctf_Ash. Keep the all-interface TCP admin listener isolated. |

## Checking an owned Windows installation

Run `node launcher/scripts/verify-local-saves.js PROFILE "C:\path\to\game"` from the repository root. Use a closed copy with backed-up player data. Follow the prompt to create new progress, then close the game. The checker observes the files and restores the selected data into a temporary folder using the launcher's production filters. It never restores over the installation, enables cloud sync, or uploads data.

| Profile | Folder to supply | Progress to create |
| --- | --- | --- |
| `caesar-iv` | Folder containing CaesarIV.exe | Save a city in Data/Saved Games |
| `cossacks-anthology` | Anthology root | Create a same-named save in each of the three original folders |
| `cossacks-hd` | Separate HD folder containing dmcr.exe | Save in the HD copy |
| `motocross-madness-2` | Folder containing MCM2.EXE | Advance Pro Circuit with a named rider. Repeat separately on RC1 |
| `slipstream-5000` | GOG root containing DOSBOX and the primary task | Save championship progress using the original engine |
| `slipstream-unity` | Separate folder containing Slipstream.exe | Save championship progress using the Unity engine |

If Windows writes to VirtualStore or a redirected save is already present, the test stops before recommending a restore. Compare the actual game state before choosing a canonical location. A matching file copy cannot prove that the engine reads it. Load the restored city, rider or championship in a disposable installation before approving the game. Replays and score attribution require separate evidence from real multiplayer sessions.
