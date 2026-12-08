# J3: TES3MP, JK2MV and OpenMerc

Reviewed December 7, 2026 (America/Chicago); UTC receipts retain December 8 timestamps. All three source reviews are complete. **Zero catalog operations**: each current edition already has `saves:false`, which remains appropriate. J3 is a valid empty/null-id wave, not three artificial mutations. Nothing applied; not gameplay tested.

## morrowind/tes3mp

reviewed-server-managed-progress. Retain existing saves:false; no catalog operation needed.

Catalog Windows desktop 0.8.1 client/browser route; server-hosting is a separate role, even when tes3mp-server.exe is present in the package. No Unix route inferred from parent OpenMW.

- Current versionLabel is tes3mp-0.8.1-vr, but asset regex excludes the VR client. resolveDownload in launcher/services/main/core.js searches older releases for a matching asset, selecting tes3mp.Win64.release.0.8.1.zip. Label is not installed identity.
- Exact official desktop ZIP was listed and only server Lua source extracted. server/scripts/player/json.lua saves self.data to player/<account>.json through jsonInterface under config.dataPath; world/json.lua separately persists world/coreVariables.json and world/world.json.
- Player base.lua contains login.passwordSalt/passwordHash and legacy password migration in the same player data that SaveToDrive serializes. Do not copy server/data/player JSON as a client campaign payload.
- Pinned client StateManager disables multiplayer quicksave/quickload. Upstream README describes state persistence controlled by server-side Lua. OpenMW single-player save directories do not represent the authoritative multiplayer world.

Primary sources:

- https://github.com/TES3MP/TES3MP/blob/68954091c54d0596037c4fb54d2812313b7582a1/README.md
- https://github.com/TES3MP/TES3MP/blob/68954091c54d0596037c4fb54d2812313b7582a1/apps/openmw/mwstate/statemanagerimp.cpp
- https://github.com/TES3MP/TES3MP/releases/download/tes3mp-0.8.1/tes3mp.Win64.release.0.8.1.zip
- https://github.com/TES3MP/TES3MP/wiki/Quickstart-guide

## star-wars-jedi-knight-ii/jk2mv

reviewed-no-local-campaign-progression. Retain existing saves:false; no catalog operation needed.

Exact 1.4.1 portable Windows, Intel macOS and amd64 Linux release routes. Multiplayer client/dedicated server only; do not inherit Jedi Outcast single-player campaign saves.

- Current configs name official mvdevs/jk2mv 1.4.1 assets for each desktop platform. Tagged README builds jk2mvmp/jk2mvmenu and jk2mvded; the official download instructions explicitly require running JK2 multiplayer.
- Pinned sv_ccmds.cpp registers match/map/admin commands, including bot-oriented spmap, but not a single-player campaign save/load subsystem. spmap is not evidence of original story-campaign save ownership.
- Maps/models/mod downloads, demos, configuration and server/admin credentials are not resumable local campaign progression. Any mod/server persistent ranks or accounts belong to that server and are outside stock-client save sync.

Primary sources:

- https://jk2mv.org/downloads/
- https://github.com/mvdevs/jk2mv/blob/e18a1e280f641b9cca3970851f4208c77efafab0/README.md
- https://github.com/mvdevs/jk2mv/blob/e18a1e280f641b9cca3970851f4208c77efafab0/src/server/sv_ccmds.cpp

## soldier-of-fortune-platinum-edition/openmerc

reviewed-opt-out-embedded-credentials. Retain existing saves:false; exact local progress exists, but raw payload is not credential-free. No catalog operation needed.

Catalog separate-copy locate-then-zip Windows/Linux openMERC route. Label 0.2.2 and current latest matching 0.2.5 both reviewed; no native macOS profile inferred.

- Both official Windows and Linux archives were downloaded/listed read-only. Shipped readmes and filesystem.c bind default FS_Userdir to executable/openmerc/user when the shipped openmerc directory exists. Save container path is FS_Userdir()/save/<name>.sof; custom -user/+set user changes it. Root discovery is complete, not an access blocker.
- Campaign container contains auto.sof, quick0..3.sof, save00..99.sof and console-named slots. current.sof is staging. Settings are partly inseparable in saved cvars and can be disclosed; that alone is not the blocker.
- sof_save.c saves only CVAR_SAVEMASK cvars; password/spectator_password (0x0002) and rcon_password (0) do not enter through that cvar chunk loop. Checking that loop alone would miss the actual credential path.
- In BOTH v0.2.2 and v0.2.5, password and spectator_password are USERINFO fields; cl_network.c sends Cvar_Userinfo; p_client.cpp ClientUserinfoChanged retains the raw string in pers.userinfo. save_records.cpp WriteClientGame copies its 512 bytes into CLNT at offset 204; WriteClientLevel also copies the entire gclient_t into OMCL. The raw .sof file can therefore contain a retained connection password. Autosaves also use the game/client section; choosing auto.sof does not establish secret exclusion.
- The safety blocker applies to the open-source module mode B itself, not just unknown retail mode A. Upstream readmes also reject A/B interchange. Newer version supports architecture-specific layout conversion, so a blind byte deletion/regex or generic JSON projection cannot safely sanitize this binary container.

Concrete blocker: Upstream credential-free campaign export/save change, or a version/mode/architecture-aware .sof projection that validates/rebuilds chunk lengths/checksums, strips credential keys from every serialized userinfo copy (CLNT and OMCL), preserves current local credentials on restore, and proves game-load compatibility. No such capability is added in this task.

Primary sources:

- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/engine/src/common/filesystem.c
- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/engine/src/common/sof_save.c
- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/engine/src/common/header/shared.h
- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/engine/src/common/sof_cvartable.h
- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/engine/src/client/cl_network.c
- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/game/src/p_client.cpp
- https://github.com/sidreshot/openMERC/blob/b54c135a16bcf95a33da8e18662a46940ff5fa28/game/src/save/save_records.cpp
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/engine/src/common/filesystem.c
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/engine/src/common/sof_save.c
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/engine/src/common/header/shared.h
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/engine/src/common/sof_cvartable.h
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/engine/src/client/cl_network.c
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/game/src/p_client.cpp
- https://github.com/sidreshot/openMERC/blob/57c1f42f5bd418c16dcf4717ce669a8339f8c12c/game/src/save/save_records.cpp
- https://github.com/sidreshot/openMERC/releases/tag/v0.2.2
- https://github.com/sidreshot/openMERC/releases/tag/v0.2.5

No source-access blocker is asserted. OpenMerc's confirmed raw credential path prevents a file-only rollout; it is not left unreviewed. TES3MP hosting data is not reclassified as credential-free client progression. Source hash receipts and current exact public configs are in the JSON companion.
