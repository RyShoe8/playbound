# Private game host verification, 16 December 2026

Use an unprivileged staging node with private networking and a fresh GAME_HOST_GAMES_DIR. Keep these flags unset on the production agent. A successful test spawn confirms startup, not a remote join or customer readiness. The server-only copies live in the private Rogly portable inventory. The agent can restore them by slug through provisionPrivateMaster. Never include a working room or local credentials in a publication.

| Slug | Enable in staging only | Package | Verified locally after restoring from Rogly |
| --- | --- | --- | --- |
| fistful-of-frags | PLAYBOUND_SOURCE_STAGING=1 | SteamCMD 295230, build 27438194 | UDP 27650, 6 slots, authenticated status, 22 minutes, fof_depot to fof_impact |
| no-more-room-in-hell | PLAYBOUND_SOURCE_STAGING=1 | SteamCMD 317670, build 24996675 | UDP 27660, 6 slots, authenticated status, 22 minutes, nmo_broadway to nmo_cabin |
| openspades | PLAYBOUND_OPENSPADES_STAGING=1 | Piqueserver 1.4.2, Linux x86-64, Python 3.12 | UDP 32887, localhost status on TCP 32886, Classic CTF at 12 slots and Random Territory Control at 8 |
| unreal-tournament | PLAYBOUND_UT99_STAGING=1 | LinuxGSM UT99 469b i386 | UDP 27770, query 27771, Deck16 DeathMatchPlus at 12 slots and Face CTFGame at 8 |

## Managed deployment, 17 December 2026

The four managed recipes now use separate Unix identities and per-room workspaces. The original staging flags below remain reserved for local-only runs. The published Rogly trees were restored, pinned and enrolled on the PlayBound node. The agent hands verified room sockets to the network supervisor. No customer gameplay or external join was tested during this migration.

For a new node, restore the approved portable inventory as the hosting account to an empty directory. Run `tools/prepare-room-inventory.py DIRECTORY` as that account, review the four resulting SHA-256 digests against ROOM_PINS, then run `tools/enroll-room-inventory.py DIRECTORY` as the operator with the current root helpers installed. Link each unused game cache location to its corresponding immutable directory. Keep the deployment private until the hashes match. Updating a Steam download alone cannot replace the pinned installation.

## Concurrent isolation check

Private staging on 16 December restored all four masters from Rogly. Each game
ran twice concurrently under separate systemd DynamicUser identities with
PrivateNetwork, PrivateTmp, ProtectSystem=strict, ProtectHome, ProtectProc=invisible,
NoNewPrivileges, inaccessible host credentials, and a disposable installation
copy under its own private /tmp. Both instances passed the modes and capacity
checks above. Both Source pairs answered authenticated console commands and
changed levels. The final No More Room in Hell restore used the resumable reader.

These staging results do not establish customer joins or recovery. Never hand the cloud download service environment
to a game process.

## Updating the masters

- For the Source games, use the matching Steam server app IDs. Validate the installer manifest, engine library, game library and default map before activation. Run tools/source-private-smoke.mjs with the game slug in a private network namespace. Verify registration and external joins separately. The local fallback reads authenticated status when LAN mode ignores A2S.
- OpenSpades requires manual review. Use a clean Python 3.12 environment, install binary wheels only from https://pypi.org/project/piqueserver/ into openspades/lib with --no-compile, and exclude generated bin entrypoints. Use python3 -B -S -P with PYTHONPATH pointing at that lib directory. Importing system site packages caused a Twisted startup error. Only bundled map generators are permitted since they execute Python.
- UT99 requires manual review. Check the server-only archive and digest against https://github.com/GameServerManagers/LinuxGSM/blob/master/lgsm/modules/install_server_files.sh and review the latest compatible OldUnreal patch before public access. The tested ut99-469b-linux-i386-linuxgsm-20261102.tar.xz SHA-256 is 00505b879125ad10c5f1051f641be1dbf0f29523a7247d9c8a041f6e9d0eee65. Preserve the System directory layout and executable bit on ucc-bin. Keep web administration and public uplinks disabled in staging.
- For each replacement, compare the full remote archive digest, build the portable inventory, export and publish the catalog, then restore to a separate directory and repeat the checks above. Confirm the previous game selections remain unchanged before approving the catalog.
- Before rentals, verify separate per-customer writable directories and runtime identities, simultaneous rooms with non-overlapping ports, external player join and leave, access control, and recovery of customer data. Only empty counts and configured limits were tested here.
