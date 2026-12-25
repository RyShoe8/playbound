# Offline dedicated room checks

These checks take private staging directories as arguments. They do not start game processes, allocate public ports, change enrollment, or publish files. Keep packages and credentials outside Git. Run the Python checks as an unprivileged Linux user with Python 3.11+, bubblewrap and 7-Zip. The database check requires Docker.

## Renegade X

The input directory contains Totem Arts patch 18038 instructions saved as manifest.json and the unpacked server/ tree. Verify the release against the instructions hash published at https://version.totemarts.services/release.json before changing the pin. Run the following from game-host/tools.

    python3 -IB pending_room_assets.py renegade-x "$RX_STAGE"

For the smaller private server package, retain the original pinned manifest.json under RX_STAGE and pass the unpacked directory containing profile.json. This checks the exact file list and hashes against the publisher manifest without requiring client movies or Win32 binaries.

    python3 -IB pending_room_assets.py renegade-x "$RX_STAGE" --portable "$UNPACKED"

The command checks every file, prepares a private CNC-Canyon configuration, then runs a shell in an isolated network and mount namespace. It verifies the engine and maps are read-only and that logs go to the private room. The configuration uses namespace-local ports. The private overlay disables the bundled remote console, its logging and the default outbound developer bot destination. This does not implement a customer console. Do not forward those ports directly. For the Wine 9.0 host, place wine-mono-8.1.0-x86.msi from https://github.com/madewokherd/wine-mono/releases/tag/wine-mono-8.1.0 beside manifest.json. The check verifies its SHA-256 before installation. Run under a temporary systemd unit with User=playbound, PrivateTmp=yes, MemoryMax=2500M, CPUQuota=100%, TasksMax=160 and RuntimeMaxSec=380. Use an operator-owned script directory. The check requires xvfb-run, xdpyinfo, xauth, Wine and bubblewrap.

    python3 -EBs check_renegade_wine.py "$RX_STAGE"

This initializes two temporary Wine prefixes, checks display authentication and reopens the first prefix to check registry, logs and configuration. No game code runs. Extreme rentals use the isolated customer bootstrap on CNC-Canyon with up to eight players. Reserve 2 cores and 8 GiB per room. A private boot peaked at 5.3 GiB. Public joins and production recovery remain unverified. Never infer live memory from the downloader or shell check.

## Firestorm

Totem Arts publishes the server as its own product, tsserver, separate from the client. On the staging host install xdelta3, then run the following from game-host/tools with a new directory. It downloads release 1.1.1266 (TSServer18847), checks the publisher manifest and every file, and adds the pinned Wine Mono package.

    python3 -I stage-firestorm.py "$FIRESTORM_STAGE"

The resulting profile.json must match the firestorm pin in customer-xonotic-assets.py. The download is about 2.1 GB. Party and community rooms read the same files from /opt/playbound-host/games/firestorm. Rentals read the root-owned copy at /usr/local/libexec/playbound-isolated-firestorm-data-v1. Install Wine, Xvfb and the customer runtime first.

The daily archive job rejects the rentals copy, and reports the whole run as failed, unless everything in it is owned by root and read-only, including the top folder. As root on the game server:

    I=/usr/local/libexec/playbound-isolated-firestorm-data-v1
    test ! -e "$I" && cp -r --no-preserve=all "$FIRESTORM_STAGE" "$I.partial"
    chown -R root:root "$I.partial"
    find "$I.partial" -type f -exec chmod 444 {} +
    find "$I.partial" -type d -exec chmod 555 {} +
    mv -T "$I.partial" "$I"

Each room uses three UDP ports from 28520 to 28549 and only the first is public. The room disables remote console, the studio's outbound console bot, the public listing and a profiling listener on fixed port 13000 that two rooms cannot share. An idle room on Linux used about 1 GB of memory, a fifth of a core and a 1.6 GB Wine prefix. Reserve 2 cores and 6 GiB. The first start took about 35 seconds and later party starts about 14 seconds.

Rentals run with the discord and Rx_TCPLink plugins turned off. Both read the game's own memory through ptrace when they load, which the rental syscall filter refuses, and the engine then crashes. Rx_TCPLink carries the remote and outbound consoles, which rooms already disable. Party rooms keep both plugins.

The client joins with UDK.exe address:port, as documented at https://wiki.totemarts.games/wiki/Command_Line. Client and server must be the same release, so stage a new server whenever Game Centre ships a client update. The daily release check reports a new server build.

## MechWarrior: Living Legends

The team's launcher updates the game file by file from mechlivinglegends.net, and that copy includes the Crysis Wars dedicated server. On the staging host run the following from game-host/tools with a new directory. It downloads release 0.20.2 (9.8 GB), checks the publisher manifest and every file, and executes nothing.

    python3 -I stage-mechwarrior-living-legends.py "$MWLL_STAGE"

Party and community rooms read it from /opt/playbound-host/games/mechwarrior-living-legends. Rooms never write there. mwllRoom.py starts each room under Wine 9.0 with its own configuration, logs and Wine prefix, a private Xvfb display, and one UDP port from 28560 to 28569. The game port also answers the player query. The web and remote consoles stay off because they listen on every address.

In a cloud container without a game client, all 39 shipped maps loaded with 0.20.2 and answered the query. Two rooms ran side by side. An idle room used about 540 MB of memory and a tenth of a core. A first start took about 30 seconds and later starts about 15. SIGINT closed the room and every Wine helper within four seconds. SIGTERM left helpers behind. One start in the first map sweep never opened its port and left its display running, and the cause was not found. Helpers now end with the room, and the next 66 starts all worked.

The game stays in PENDING_DEDICATED_GAMES and out of the website's lists of hosted games. Before opening it, install it on the live host, check the port lease, and have a player join from the real client on the same release. Then add its ports to DEDICATED_ONLY_GAMES in catalog.ts, and to PARTY_DEDICATED_GAMES for parties. Rentals also need an isolated customer runtime, which does not exist yet.

## Monster Hunter Frontier

Use the Linux package and SCHEMA.sql from https://github.com/Mezeporta/Erupe/releases/tag/v9.4.1 and the quest archive linked in the release README saved as quests.7z. The archive hash records the staged bytes only. It does not establish content rights or client compatibility.

    python3 -IB pending_room_assets.py monster-hunter-frontier "$MHF_STAGE"
    python3 -EBs frontier_runtime.py "$MHF_STAGE"
    bash check-erupe-recovery.sh "$MHF_STAGE/SCHEMA.sql"

Run frontier_runtime.py under a non-root staging account with private temporary storage. It extracts the pinned package once inside an offline namespace, validates 200,712 files including the separate Hunting Road data, and mounts one read-only content tree in two test rooms. Config is read-only in each room. Save backups are private. No game or database is started by this check.

For room_config the optional endpoint is an operator-supplied tuple (advertised IPv4, sign TCP port, entrance TCP port, channel TCP port). Only supply assigned leases. The default address is for offline checks only. Use a normal world and map each leased port unchanged in a private network namespace. Do not publish PostgreSQL, screenshots or the management API. The mount check does not supply the network bridge, the loopback database listener, a client or a live server.

The recovery check creates a disposable PostgreSQL instance with no network, restores a synthetic account and binary save, checks database privileges and stops the instance. It takes no production credentials. For room-specific enrollment and restore, install Python psycopg2 and bcrypt on the operator host and run the following offline check.

    bash check-erupe-rooms.sh "$MHF_STAGE"

The operator module erupe_rooms.py persists a separate database credential per room and creates a game login once per member. The test uses two private rooms, concurrent enrollment, and a restore with room identity verification. The caller must supply an authenticated current membership lookup to enroll. Only a literal True permits enrollment. Call revoke on removal while offline. Immediately after any database restore, call invalidate_restored_logins before allowing access or starting Erupe. This discards restored sessions and credentials while preserving characters. Fail closed if any step fails. The next authorized enrollment returns a fresh password. Production still needs the live membership adapter, private delivery of the initial password and active session disconnection. Never send database credentials to players. Verify protocol compatibility and real client save recovery independently.

## Jedi Academy

Use the Linux x86_64 archive from https://github.com/JACoders/OpenJK/releases/tag/latest matching the reviewed hash in the checker. Store it as openjk.tar.gz with openjkded.x86_64 and base/jampgamex86_64.so extracted beside it.

    python3 -EBs academy_room.py "$JA_STAGE"
    python3 -IB pending_room_assets.py jedi-academy "$JA_STAGE"

The first command uses two disposable homes to check private credentials, the Linux dynamic loader and read-only mounts without executing the engine. The second checks all four pack CRCs, default.cfg and multiplayer map headers. Exit code 2 from the second command indicates the runtime exists but Academy content is missing or incompatible. Supply licensed Jedi Academy assets0.pk3 through assets3.pk3 under base/. The map check is a prerequisite only. Verify asset provenance, runtime and network isolation before enrollment.

The offline academy_room.prepare function builds a namespace-local command for a fresh home. It accepts ffa, team, duel, ctf and siege with matching installed map names. Only the dedicated engine, multiplayer module and four stock packs are mounted from the master. This command has no public network or host port assignment. Keep the private config out of logs. Do not enroll this candidate until the customer supervisor and port leases are connected.
