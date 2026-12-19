# Offline dedicated room checks

These checks take private staging directories as arguments. They do not start game processes, allocate public ports, change enrollment, or publish files. Keep packages and credentials outside Git. Run the Python checks as an unprivileged Linux user with Python 3.11+, bubblewrap and 7-Zip. The database check requires Docker.

## Renegade X

The input directory contains Totem Arts patch 18038 instructions saved as manifest.json and the unpacked server/ tree. Verify the release against the instructions hash published at https://version.totemarts.services/release.json before changing the pin. Run the following from game-host/tools.

    python3 -IB pending_room_assets.py renegade-x "$RX_STAGE"

For the smaller private server package, retain the original pinned manifest.json under RX_STAGE and pass the unpacked directory containing profile.json. This checks the exact file list and hashes against the publisher manifest without requiring client movies or Win32 binaries.

    python3 -IB pending_room_assets.py renegade-x "$RX_STAGE" --portable "$UNPACKED"

The command checks every file, prepares a private CNC-Canyon configuration, then runs a shell in an isolated network and mount namespace. It verifies the engine and maps are read-only and that logs go to the private room. The configuration uses namespace-local ports. Do not forward those ports directly. A future customer runtime needs a private Wine prefix, display, resource limits, network leases, startup and recovery checks. The previous Wine attempt exhausted 4.8 GiB. Never infer live memory from the downloader or shell check.

## Monster Hunter Frontier

Use the Linux package and SCHEMA.sql from https://github.com/Mezeporta/Erupe/releases/tag/v9.4.1 and the quest archive linked in the release README saved as quests.7z. The archive hash records the staged bytes only. It does not establish content rights or client compatibility.

    python3 -IB pending_room_assets.py monster-hunter-frontier "$MHF_STAGE"
    bash check-erupe-recovery.sh "$MHF_STAGE/SCHEMA.sql"

The recovery check creates a disposable PostgreSQL instance with no network, restores a synthetic account and binary save, checks database privileges and stops the instance. It takes no production credentials. For room-specific enrollment and restore, install Python psycopg2 and bcrypt on the operator host and run the following offline check.

    bash check-erupe-rooms.sh "$MHF_STAGE"

The operator module erupe_rooms.py persists a separate database credential per room and creates a game login once per member. The test uses two private rooms, concurrent enrollment, and a restore with room identity verification. Production still needs an authenticated membership check and private delivery of the initial game password. Never send database credentials to players. Verify protocol compatibility and real client save recovery independently.

## Jedi Academy

Use the Linux x86_64 archive from https://github.com/JACoders/OpenJK/releases/tag/latest matching the reviewed hash in the checker. Store it as openjk.tar.gz with openjkded.x86_64 and base/jampgamex86_64.so extracted beside it.

    python3 -IB pending_room_assets.py jedi-academy "$JA_STAGE"

Exit code 2 indicates the runtime exists but Academy content is missing or incompatible. Supply licensed Jedi Academy assets0.pk3 through assets3.pk3 under base/. The map check is a prerequisite only. Verify asset provenance, runtime and network isolation before enrollment.
