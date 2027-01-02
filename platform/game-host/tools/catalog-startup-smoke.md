# Private catalog server checks

Use a separate Linux staging directory with one game directory per slug.
The test runs an actual server, checks zero players and the requested capacity
twice, stops it and checks that it released every reserved port. Six and ten are test
values. They do not establish the game's maximum player count.

The following combinations passed both checks on 2026-12-29 UTC.

| Game directory | Tested Linux build | Readiness check |
| --- | --- | --- |
| `cube-2-sauerbraten` | 20201227, protocol 260, matching `cube2_client` and Sauerbraten data | 6 | Joined coop edit and departed |
| `cs2d` | 1.0.1.8 p1 client data plus x64 dedicated server | UDP echo and a fresh Lua report on de_dust2 with LAN mode enabled |
| `cube-2-sauerbraten` | Ubuntu cube2-server and sauerbraten-server extracted together | Protocol 260 on the second port |
| `dr-robotniks-ring-racers` | Kart Krew 2.4 with matching game data | Robotnik Coaster, server information packet with connection limit |
| `dystopia` | Steam 17585 build 27317830 | RCON status on dys_broadcast |
| `neverwinter-nights-enhanced-edition` | Beamdog 8193.37-17 | Running DockerDemo, private status, UDP listener, empty console roster |
| `nova-life-amboise` | Steam 1665030 build 22618235, v1.69 | Fresh world, TCP and UDP, live plug-in count and matching Mirror limit |
| `pirates-vikings-and-knights-ii` | Steam 17575 build 24661910, srcds_linux32 | RCON status on bt_island |
| `pre-fortress-2` | 0.7.6 with Steam 244310 previous2021 build 6982827 | Source RCON on ctf_2fort with the SDK server libraries |
| `soldat` | soldatserver2.8.2_1.7.1 | Local REFRESHX response in a private copy |
| `srb2` | STJr 2.2.15 with matching game data | MAP01, server information packet with slot limit |
| `sven-co-op` | Steam 276060 build 16648738 | Console status on svencoop1 |
| `unreal-tournament-2004` | OldUnreal 3374-rc3 Linux | Native server browser reply, DM-Rankin deathmatch |
| `urban-terror` | Urban Terror 4.3.4, UrbanTerror43 directory | Quake 3 status on ut4_casa |
| `zombie-panic-source` | Steam 17505 build 26335118 | RCON host_map, users and maxplayers on zps_asylum |

## Client verification on 1 January 2027

Run from the game-host directory in a disposable, unprivileged Linux service.
Use a private network namespace with loopback only, private temporary storage,
a read-only game tree, no host credentials and an overall timeout. For example,
with `STAGE` pointing to a private staging folder and `slug` set to a row below,

```sh
systemd-run --quiet --wait --pipe --collect -p User=playbound \
  -p PrivateNetwork=yes -p PrivateTmp=yes -p ProtectSystem=strict \
  -p ProtectHome=yes -p NoNewPrivileges=yes -p MemoryMax=2600M \
  -p CPUQuota=160% -p TasksMax=180 -p RuntimeMaxSec=300 \
  -p WorkingDirectory="$PWD" -E PLAYBOUND_CATALOG_STAGING=1 \
  -E GAME_HOST_GAMES_DIR="$STAGE/games" \
  /usr/bin/xvfb-run -a /usr/bin/node tools/catalog-client-smoke.mjs "$slug"
```

| Slug | Real client required alongside the server | Capacity | Result |
| --- | --- | ---: | --- |
| `cs2d` | 1.0.1.8 p1, Linux CS2D client | 6 | de_dust2 cleared the seat 32 seconds after abrupt client loss |
| `srb2` | 2.2.15, same four data archives | 6 | Greenflower Zone passed |
| `dr-robotniks-ring-racers` | 2.4 with rendering available | 6 | Robotnik Coaster passed |
| `nazi-zombies-portable` | Vril a66caa3, 20261224144452 | 4 | ndu passed with an explicit client port |
| `unreal-tournament-2004` | OldUnreal 3374-rc3, System/UT2004 | 6 | DM-Rankin passed. The first empty reply took 54 seconds in both timed trials |
| `urban-terror` | 4.3.4, UrbanTerror43/Quake3-UrT.x86_64 | 6 | ut4_casa passed |

A pass requires a zero baseline, at least four consecutive occupied samples, an empty
reply after client exit, controlled server shutdown and free ports.
For CS2D, the test terminates only its disposable graphical client with
`SIGKILL` to simulate a lost connection. The Lua roster must return to zero
before the server receives `SIGTERM`. A forced server kill fails the test. The 75-poll
deadline accommodates UT2004. Never infer a departure from a timeout.
The Windows clients for SRB2 and Ring Racers also reached the same maps
via private UDP forwarding and returned to zero after disconnect. These
checks do not exercise direct Internet access, master services or billing.

On the final Linux runs SRB2, Ring Racers, Nazi Zombies and Urban Terror
all returned to zero within two seconds of the client stopping. UT2004
still reported the departed player after 42 seconds. Both extended tests
cleared at 54 seconds. Allow the full observation window before investigating
a stuck player count.

For an Urban Terror server-only folder, stage the matching client from the
[4.3.4 release](https://cdn.urbanterror.info/urt/43/releases/zips/UrbanTerror434_full.zip)
in the disposable test tree alongside the dedicated executable. The tested ZIP
had SHA-256 `716669cc6c525663b791852e51ff9c94d96f382be39279dab6084dddacb5a4e7`
and the Linux client had SHA-256
`31a21e05251f4126b234dd5c4ce2612cd5332d502f35bab1dbde4cb288babd3a`.

## Rebuilding the private 32-bit runtime

Run `bash tools/package-source-runtime.sh "$STAGE/games" "$STAGE/source32-20270101"`
as the staging user with a fresh output path. The two original `runtime/` trees
must match the pinned tar digest including library aliases. The tool checks
both trees, emits one archive and verifies the extracted 32-bit dependencies.
The tested compressed archive had SHA-256
`deb68b85603aebed2dd91c52d9b1e7c81d05bd85411e036dd698be7365a3edea`.

Verify `sha256sum -c SHA256SUMS` in the output directory, then extract the
archive into a disposable copy of each depot without its previous `runtime/`.
Keep the executable, game configuration and binaries local to the copy.
Run `node tools/catalog-startup-smoke.mjs SLUG SLOTS` in the same private
environment at 6 and 10 slots. Dystopia 27317830 and Zombie Panic! Source
26335118 passed all four checks after extraction. Keep these legacy libraries
private to staging. Recheck dependencies before public deployment.

## Concurrent private rooms

On 2026-12-30 UTC the fourteen games in `catalog-room-results.json` passed a
second check. From the game-host directory on a staging host with systemd,
run `python3 -IB tools/catalog-room-pair.py /opt/playbound-host/staging/NAME/games srb2`
as an operator allowed to start transient units. Use the same builds listed
above, plus the NZP Vril nightly on ndu. Nova-Life needs a separate memory test.

The two unprivileged units have separate game copies, home directories and
loopback networks. They bind the same port number in separate namespaces.
Both must report the requested capacities while running simultaneously.
The surviving server must answer again after its partner exits. Both must
release all reserved ports. This tests empty rooms only. A real client join,
public port policy, hosting permission and customer provisioning require
separate checks. The report has no effect on rental eligibility.

Keep dependencies private to their game. The test copies for Dystopia
and Zombie Panic use 32-bit compatibility libraries in each game's
`runtime/` directory, including libcurl-gnutls and libldap 2.4 respectively.
The two Sonic engine builds use `runtime/` for their linked libraries and
`-nofork` so stopping the child also closes its sockets. Ring Racers sets
both the race and connection limits.

For UT2004, stage the full game assets with the matching
[Linux community patch](https://github.com/OldUnreal/UT2004Patches/releases/tag/3374-rc3)
and `System/UCC`. The probe verifies the game port, map and mode in the reply.
For NWN, extract the [Beamdog dedicated build](https://nwn.beamdog.net/downloads/nwnee-dedicated-8193.37-17.zip)
and stage [DockerDemo.mod](https://github.com/urothis/nwserver/blob/main/DockerDemo.mod)
as `fixtures/DockerDemo.mod` beside `bin/`. The check requires the exact
module hash. Keep this fixture private. Hosting an adventure requires
selecting the actual module, its dependencies and a separate persistent vault.

## Mount & Blade checks on 2026-12-30 UTC

The commands below require the same separate staging layout. Run them from
the game-host directory with `STAGE` set to a staging folder under
`/opt/playbound-host/staging`. Never use a live server folder. Both scripts
work in separate disposable copies, leave credentials out and require loopback.

```bash
isolated=(systemd-run --wait --pipe --collect -p User=playbound -p PrivateNetwork=yes
  -p PrivateTmp=yes -p ProtectSystem=strict -p NoNewPrivileges=yes -p ProtectHome=yes
  -p MemoryMax=3200M -p TasksMax=240 -p CPUQuota=160% -p RuntimeMaxSec=115)
for n in 6 10; do
  "${isolated[@]}" /bin/bash "$PWD/tools/warband-shutdown-smoke.sh" "$STAGE/games/mount-and-blade-warband" "$n"
done
"${isolated[@]}" /bin/bash "$PWD/tools/bannerlord-private-smoke.sh" "$STAGE/games/mount-and-blade-ii-bannerlord" "$ASPNET_ROOT"
```

* Warband 1.174 uses the original Native deathmatch configuration in a
  fresh 32-bit Wine prefix with Xvfb and xdotool. At both requested sizes the
  test saw a fresh mission log, UDP 7240, a clean exit and port release.
  The server's own ID 0 log line cannot certify a human player count.
* Bannerlord Linux build 26569029 requires the Linux custom server arguments
  and the ASP.NET Core shared framework for the multiplayer assemblies.
  `ASPNET_ROOT` points to a separate extraction of Microsoft's Linux x64
  ASP.NET Core runtime 8.0.33, matching the game's bundled .NET version.
  Check the archive SHA-512 against the [Microsoft release metadata](https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/8.0/releases.json)
  before extracting. Only the scratch copy uses the additional framework.
  This reached service discovery. Authentication, a listening port and a
  player join still require an authorized online test.

## Pre-Fortress 2

Use the [upstream mod](https://github.com/Pre-Fortress-2/pf2/releases/tag/0.7.6)
and the previous2021 branch of the dedicated SDK. Put the extracted `pf2`
directory beside `srcds_linux`. In a new, disposable copy of that directory
tree, run these commands from the folder containing `srcds_linux` on Ubuntu
with the i386 runtime installed. The SDK looks for the dedicated server with a
suffix and the mod looks for its libraries without that suffix. Keep aliases
in the game's private library path. Leave Steam and the original files intact.

```sh
set -eu
test -s pf2/bin/server.so
test -s /usr/lib/i386-linux-gnu/libstdc++.so.6
mkdir -p runtime/sdk2013
ln -s /usr/lib/i386-linux-gnu/libstdc++.so.6 runtime/
ln -s ../../pf2/bin/server.so runtime/sdk2013/server_srv.so
for file in bin/*_srv.so
do
  name=${file##*/}
  ln -s "../../$file" "runtime/sdk2013/${name%_srv.so}.so"
done
```

Players need the [mod and matching client SDK](https://prefortress.com/download/).
The SDK executable alone cannot identify an installed mod.

## Licensed id Tech 3 games

The private recipes check for complete file sets before launching. Supply
the operator's own patched files. Partial directories and empty packs fail.

* `quake-iii-arena/ioq3ded` uses [baseq3/pak0.pk3 through pak8.pk3](https://ioquake3.org/help/players-guide/)
  and checks the server reply for `q3dm1`.
* `return-to-castle-wolfenstein/iowolfded.x86_64` uses the
  [multiplayer Main files](https://github.com/iortcw/iortcw) in lowercase
  `main/` and checks for `mp_beach`. The free patch lacks mp_pak0–2.
* Keep using `academy_room.py` for Jedi Academy so the release and
  multiplayer maps are validated separately.

## Don't Starve Together

Run `node tools/dst-offline-smoke.mjs` inside the same isolated service
described below with `GAME_HOST_GAMES_DIR` set to the absolute games root.
It uses a temporary offline cluster at 11000. Build 768999 silently falls
back to 10999 for LAN ports outside 10998–11018. The test checks two live
console replies per run, clean shutdown and port release. It requests a
checkpoint and checks for a nonempty save on disk. The 4-slot and 6-slot
parties must have distinct world IDs. Reopening the first party on the
same port must retain its original ID.
Use an authorized Klei token for a separate online check at the managed port.
Never put a token in the disposable test directory.

## Repeat a check

Start in the staging directory with the game-host files in `agent/` and
disposable game trees in `games/`. Run one test at a time per game.
Never point the test at live server files. Use a non-root service account
with write access only to the staging games and a private temporary folder.

```sh
set -eu
for slots in 6 10
do
  systemd-run --wait --pipe --collect -p User=playbound -p PrivateNetwork=yes \
    -p NoNewPrivileges=yes -p ProtectHome=yes -p ProtectSystem=strict \
    -p "ReadWritePaths=$PWD/games" -p PrivateTmp=yes -p MemoryMax=2400M \
    -p CPUQuota=140% -p RuntimeMaxSec=120 -p "WorkingDirectory=$PWD/agent" \
    /usr/bin/env HOME="$PWD/games" GAME_HOST_GAMES_DIR="$PWD/games" \
    PLAYBOUND_CATALOG_STAGING=1 node tools/catalog-startup-smoke.mjs srb2 "$slots"
done
```

These tests do not write managed startup receipts, open public ports or
change rental eligibility. Before promotion, follow the
[dedicated hosting checklist](../../../docs/dedicated-server-game-checklist.md).
Check remote clients, permissions, isolation, recovery and the management
path for the exact supported build. An empty-room response does not prove
that human and bot counts work during play.

### Recovery with two rooms

From the test agent directory repeat the private service setup with read-only
game files, an empty `/run`, `PrivateNetwork=yes`, `PrivateTmp=yes`, a 225-second
timeout and `PB_PRIVATE_MANAGED_TEST=1`. Run
`node tools/managed-catalog-smoke.mjs <slug>` once per game. The script uses
a temporary registry and restarts only its own test agent. It compares both
processes and capacities after recovery, replaces one room on the released
port, checks the surviving room again and stops both.

* Dystopia, Pirates, Vikings & Knights II and Pre-Fortress 2 each use a
  private configuration and console password per room.
* CS2D and Soldat run writable copies with two bots in the first room, one
  in the second and none in the replacement. Each must report zero humans.
* Nazi Zombies Portable uses four, two and three seats respectively.

### Client isolation after restart

For a real client, stage the client files from the table above in the same
layout as the standalone check. Run the managed command under Xvfb with
`--client` after the slug. Allow 360 seconds per title. The agent must
recover both processes before the client connects. The check samples both
rooms together, verifies the target reports one human and the sibling
reports none, then restarts only the test agent with the player present.
Both original processes must survive. The empty room is replaced during
the session and its replacement must reuse the released port. The client
must still occupy the original target and its count must clear on departure.
Bot counts are checked separately on CS2D.

SRB2, Ring Racers, Nazi Zombies, CS2D, UT2004, Cube 2 and Urban Terror
passed the January managed client run. The Urban Terror client stayed
connected for 15 occupied samples. On loopback, the generic Quake 3
query mistook a zero-ping human for a bot. The 4.3.4 browser reply has
explicit totals. A separate bot-only check returned one client and one
bot. Subtract bots from clients and reject unknown or inconsistent totals.

Cube 2 uses Ubuntu packages `cube2` and `sauerbraten` extracted alongside
their matching server packages. Keep `usr/lib/cube2/cube2_client` and
`usr/share/games/sauerbraten` under the staging game directory. The dedicated
test used UDP 28853, query 28854 and LAN discovery 28784 on loopback. Only
the first two are candidates for a future public profile.

Soldat 2.8.2 accepted a loopback game argument but still bound its TCP
administration listener on all interfaces in the isolated namespace. Keep
it off public networks. No public port lease was added.

### Arma 3 base game

Use the same unprivileged private service, with a disposable copy under
`/tmp/NAME/arma-3` containing Steam depots 233781 and 233783. Set
`GAME_HOST_GAMES_DIR=/tmp/NAME` and `PLAYBOUND_ARMA3_STAGING=1` alongside
`PLAYBOUND_CATALOG_STAGING=1`. Run `node tools/arma3-private-query.mjs`.
Use a fresh extraction of both archives. Verify the content manifest before
testing, including actual PBOs as well as their signatures. Allow 400 seconds
for extraction and five sequential starts. In the temporary profiles only,
the trial uses persistent mode and `-autoInit` to load the selected mission
without a player. Production settings are unchanged.

The trial requires a matching mission file and world, a completed mission read,
a game start, three consecutive matching Steam replies after that start, clean
exit and release of the UDP range. On the 991-file stock package the server
logged `addons/characters_f.pbo` as loaded and then warned about
`a3_characters_f` before it began reading a mission. Report that specific
early warning separately. Missing files, any other dependency error or the
same warning during mission loading still fail the trial. Only a client can
confirm gameplay. Cold War Rearmed III requires its separate preset and tests.

### Warband under Wine

For the TaleWorlds 1.174 package, run `bash tools/warband-private-smoke.sh`
in the same private service with a 32-bit Wine runtime, Xvfb, a 135-second
timeout and a 3200 MiB memory limit. The Native test checks fresh logs and
two simultaneous UDP listeners. To check the reported capacity, run the
single-room shutdown trial above with `-E PLAYBOUND_WARBAND_CAPTURE=1` in the
systemd arguments. Review the emitted base64 PNG from the private console.
The game reported six and ten total and private seats respectively, with
listing disabled in both trials. The synthetic server ID is not a human.

### Wreckfest under Wine

Use the staged stock Steam tool 361580, Wine 64-bit, Xvfb, xdotool and
ImageMagick. From `$STAGE`, with the `isolated` array defined above, run

```bash
for n in 6 10; do
  "${isolated[@]}" -p "WorkingDirectory=$PWD" -E PLAYBOUND_WRECKFEST_CAPTURE=1 \
    /usr/bin/xvfb-run -a /bin/bash "$PWD/agent/tools/wreckfest-private-smoke.sh" "$n"
done
```

The two numbered archives next to the executable are required. The trial
creates a temporary Wine prefix, requests a private room, checks both UDP
ports and runs `list` before and after adding one bot. Review the emitted
console image for the empty roster and the bot's `[B]` marker. The test
requires a fresh join event and clean `exit` with both ports released.
A null Steam query is unresolved, even if the console shows the bot.
There is no public game listing or human client in this test.

### Nova-Life

In the same private environment, run `bash tools/compile-nova-probe.sh`
once per staged build using the .NET 8 SDK. It compiles the small local
[plug-in](https://docs.team-nova.fr/api/Life.Plugin) against the game's
own assemblies. Then use the smoke command with `nova-life-amboise` and
`-p MemoryMax=5550M -p MemoryHigh=5150M` in place of the example memory
limit, with at least 7.6 GiB available before starting. Run sequentially.
The test host killed the server at a 4300M limit. These limits apply to
the test only and do not establish a safe rental allocation.

The test compares the live [serverSlot](https://docs.team-nova.fr/api/Life.ServerInfo)
with the active network connection limit. A fresh empty connection list
is enough for a private startup check. Verify the Steam connection separately
and distinguish signed-in players from connecting clients before publishing.

## Startup without verified player counts

Use the same private service configuration as above with a 180-second
service timeout. Replace the node command with
`bash tools/catalog-startup-only.sh broke-protocol "$slots"` or
`bash tools/catalog-startup-only.sh operation-harsh-doorstop "$slots"`.
The scripts leave the staged server settings alone. Both passed with six
and ten slots requested. Only Argonne returned a verified live capacity.

* BROKE PROTOCOL 1.44.4 uses the stock Linux package, Default map and
  a local whitelist. The test waits for navigation generation and UDP
  readiness. It never invokes the package's system installer.
* Operation: Harsh Doorstop Steam tool 950900 build 26092802 uses
  Argonne in LAN mode with a temporary RCON password. A hibernating server
  can take more than 700 ms to return a command result. Wait for an actual
  response to `status` and `getall GameSession MaxPlayers`. The trial confirmed
  0/6 and 0/10 twice each. It rejects empty replies, ambiguous counts and
  unrelated maps. Remote players and Steam access remain unverified.

## Puck needs outbound Steam access

The offline test reached Steam initialization but could not log in.
For Steam tool 3481440 build 27500815 (B1692), use a clean Linux installation
and the local Ubuntu 24.04 Docker image. From the staging directory run
`bash agent/tools/puck-private-smoke.sh games/puck 6` or repeat with 10.
The test uses the host's public CA bundle, anonymous Steam, a temporary
password and no published ports. It checks Steam connectivity, TCP and UDP
on 30609, the engine's readiness message and socket release. The slot value
is only a request until a live player-count source confirms it. Keep Puck
out of automated rotation until that check exists.

### Private Windows client

Use an operator SSH alias with a known host key and permission to start a transient service. The agent and read-only game directories must be under the same private test folder. Use a full copy of the game-host package with the test scripts. Never point this at the production agent. From the matching local game-host checkout run the following, replacing the example paths and SSH alias.

```sh
node tools/catalog-windows-join.mjs test-host /opt/playbound-host/staging/example/agent /opt/playbound-host/staging/example/games sven-co-op
```

Wait for `READY`, then start one matching game client with the arguments below. Use a test profile. Close the game normally at `DISCONNECT`. Wait for the final room teardown result and a zero exit code. Only the first local UDP peer can use the stream. The remote service has its own private network and temporary directories. It runs as the unprivileged game user, without the production lease socket or agent credentials.

| Slug | Windows client and server | Map | Client arguments |
| --- | --- | --- | --- |
| sven-co-op | Steam 16648734 and 16648738 | svencoop1 | `+connect 127.0.0.1:39631` |
| pirates-vikings-and-knights-ii | Steam 24661905 and 24661910 | bt_island | `pvkii_win64.exe -game "<absolute path to pvkii folder>" -ip 127.0.0.1 +connect 127.0.0.2:39632` |
| dystopia | Steam 27317821 and 27317830 | dys_broadcast | `-game "<absolute path to dystopia folder>" -ip 127.0.0.1 +connect 127.0.0.2:39632` |
| zombie-panic-source | Steam 26335113 and 26335118 | zps_asylum | `-game "<absolute path to zps folder>" -ip 127.0.0.1 +connect 127.0.0.2:39632` |
| srb2 | 2.2.15 | Greenflower Zone | `-nodownload -connect 127.0.0.1:39631` |
| cs2d | 1.0.1.8 p1 | de_dust2 | `-offline -join 127.0.0.1:39631` |
| nazi-zombies-portable | Vril a66caa3, matching progs.dat | ndu | `-ip 127.0.0.1 -port 39631 +connect 127.0.0.1` |

Dystopia and Zombie Panic need distinct loopback addresses on both sides. Wait for the map to load. A seat can be reserved before the game exchanges regular traffic. The test requires traffic in both directions after recovery and two empty readings on departure. Lost clients may take more than a minute to clear.

[Vril assigns a separate UDP socket to each player](https://github.com/nzp-team/vril-engine/blob/a66caa3/source/platform/sdl/net_dgrm.c#L963-L990). The private test checks its owner before following the handoff. Relaying only the initial port counted a seat but stopped after one packet in each direction. Normal Windows exit passed. One abrupt disconnect returned an invalid count, so keep abrupt loss and public port handling open. Never open a range of ephemeral ports to reproduce this check.

## Additional private verification

On 1 January 2027 the Pirates, Vikings & Knights II Windows client reached
bt_island, held a seat during agent recovery and sibling replacement, then
returned to zero. Soldat 1.7.1.1 sent and received UDP with
`-join 127.0.0.1 39631` but never registered a player. Keep its administrative
TCP port inside the private namespace. Pre-Fortress 2 shares the Source
transport and still needs a matching client.

In the same isolated managed test environment, use
`node tools/managed-catalog-smoke.mjs <slug> --agent-crash`. This kills only the
harness's own disposable agent after two rooms answer. The replacement must
recover the original game process start times, PIDs, ports, room IDs, separate
profile markers and counts. The test then replaces one room and checks
the survivor. Pirates, Vikings & Knights II, Pre-Fortress 2, Neverwinter
Nights EE (DockerDemo only) and Soldat passed with 10, 6 and 4 slots. The
Soldat test also checked two, one and zero bots respectively.

### Two independent test networks

Run `python3 tools/private-sibling-smoke.py "$STAGE" <slug>` from a trusted
game-host checkout on the staging machine with permission to run systemd
units or Docker. Do not execute privileged scripts out of a writable game
directory. Use a clean staging tree and run only one pair at a time.
The supervisor waits for both independent network identifiers, rechecks
and stops the first server, then rechecks and stops the survivor.
A failed check, duplicate namespace or nonzero shutdown fails the run.

| Slug | Verified in the simultaneous run | Still unverified |
| --- | --- | --- |
| `mount-and-blade-warband` | Native missions, UDP 7240 in both networks, window active on recheck, clean exits | Occupied roster |
| `wreckfest` | One bot joined each, query and game listeners survived in the second network, clean exits | Native Windows Steam queries and human counts |
| `broke-protocol` | Whitelisted Default map, navigation and UDP 28600 | Live limits, registration and hosting rights |
| `operation-harsh-doorstop` | Two RCON readings per Argonne server, 0/6 and 0/10, including the survivor | Occupied roster and Steam access |
| `puck` | Anonymous Steam, unlisted password-protected rooms, TCP and UDP on distinct ports | Actual capacity and occupied roster |

Puck requires outbound access. Even with distinct Docker networks and no
published ports, the backend rejected the second registration with the same
IP and port. Reserve different game ports per external IP. The paired smoke
uses 30609 and 30610. The single-room smoke retains 30609. No customer
allocator or rental availability changes here.

### Nova-Life database restart

Use the previous private Linux service settings with a fresh compiled probe.
Mask the staged `nova-life-amboise/Servers` directory with a new writable
tmpfs mounted only inside this unit. Never use an existing world. For example,
add this property to the systemd-run command before starting the Node process.

```sh
-p "TemporaryFileSystem=$STAGE/games/nova-life-amboise/Servers:rw,mode=0700,uid=$(id -u playbound),gid=$(id -g playbound),size=160M"
```

Run `node tools/nova-restart-smoke.mjs` with Python 3 and SQLite available.
Allow at least 2 GiB of spare available memory beyond the unit limit and run
alone. With MemoryMax=5100M, MemoryHigh=4890M and swap disabled for this unit,
both boots reported 0/6 from fresh readings. The running processes opened the
same life.db, a disposable marker survived, SQLite quick_check passed and all
reserved ports closed. Peak cgroup usage was 5,128,585,216 bytes. This does
not measure player load, gameplay saves or Steam connectivity.

## January 1, 2027 party and hosting checks

All starts below used isolated temporary rooms. No production agent restart,
customer data, new public listener or new rental authorization was involved.

| Game | Observed | Remaining hosting check |
| --- | --- | --- |
| MechWarrior Living Legends 0.20.2 | On the installed build, two private rooms returned 0/4 and 0/8. The first port reopened at 0/6 while the second still reported 0/8. The Windows manifest matched all 782 files. | Standard parties can use the browser name. Verify Internet listing and reachability, isolated customer provisioning and rental rights separately. |
| Firestorm | CQ-Rift and CQ-Fissure reused UDP 28520. Both released the full range. | No query socket on 28522. Six and ten were requested limits only. Check occupancy and commercial rights. |
| Arma 3 | Retained the five verified stock mission results above. | Check the archived production restore path and hosting rights. CWR III needs its own packages, mission and authorization. |
| Minecraft | Two Java workers reported 0/4 and 0/5 with separate identities. Recovery, pool exhaustion and backup isolation passed. Bedrock 1.26.70.3 with outbound signaling reported 0/4 and recovered the test world. | Production worker leases, external routing, Bedrock allowlist and applicable hosting terms. |
| Don't Starve Together | Two distinct offline worlds and a 4/6/4 restart sequence passed. | Authorized Klei cluster token for online testing. |
| s&box 27691438 | Sandbox loaded Flatgrass. The query socket opened on 28611 without a roster. | Verify Steam registration and [relay lobby ID](https://sbox.game/dev/doc/networking/dedicated-servers/) instead of treating the query port as a game address. |
| BATTALION 9333212 | Driver logged a bind but only the query socket was visible. Offline session creation failed. | Online Steam registration, actual game transport and occupancy. |
| No Love Lost 14189855 | Atalanta opened UDP 28620 and 14001. The 4450 MiB service ran out of memory. A 5500 MiB service survived the sample interval. | Query port 28621 stayed closed. Verify online registration, roster and steady-state memory. |
| Dysterra 23610198 | Reproduced exit 222 before binding under Wine. | Use native Windows to check startup, world persistence and roster. |
| Bannerlord 26569029 | Multiplayer reached offline service discovery with paired .NET and ASP.NET Core 8.0.34 frameworks. | TaleWorlds token, registration and occupancy. |

Use `bash tools/bannerlord-private-smoke.sh "$stagedGame" /usr/lib/dotnet 8.0.34`
inside the private service when both servicing frameworks are installed.
The two-argument form still expects the original 8.0.33 runtime.

For Firestorm, run `node tools/firestorm-party-smoke.mjs` inside a dedicated
transient service with `PrivateNetwork=yes`, private temporary storage,
`HOME=/tmp`, `PLAYBOUND_CATALOG_STAGING=1` and the staged games tree mounted
read-only. Hide the network supervisor socket. Use a disposable service
with `KillMode=control-group` and `KillSignal=SIGKILL` for residual Wine
device helpers only. The script stops both rooms and checks their ports
before normal exit. Never change the live agent's shutdown policy.

For Bedrock, run `bash agent/tools/bedrock-outbound-smoke.sh "$stage"` as
the operator of a root-owned staging tree with a reviewed agent copy and
a preloaded Ubuntu 24.04 image. The game runs unprivileged in an ephemeral
bridge namespace with no published ports. Only this test needs outbound
Microsoft signaling. Use `check-private-fleet.sh` for the isolated Java
worker pool. Neither test provisions production workers.
