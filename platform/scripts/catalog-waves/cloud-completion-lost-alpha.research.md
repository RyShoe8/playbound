# Lost Alpha DC 1.4007: shipped root review

Prepared guarded recipe and implemented capability; public `saves:false` remains unchanged until parent application. J owns the generic module and recipe; I integrated context/resolver/operations and H integrated schema. No pending/DB/commit writes here. No gameplay test performed.

The licensed staging installer was successfully listed with official
[innoextract 1.9](https://constexpr.org/innoextract/), downloaded over verified
HTTPS. Its ZIP SHA256 is
`6989342c9b026a00a72a38f23b62a8e6a22cc5de69805cf47d68ac2fec993065`.
Only the two `fsgame.ltx` members were extracted to temporary storage. Neither
installer nor game was executed. No player save content was inspected.

The setup PE reports product/file version 1.4007. Its SHA256 is
`41072bc36c82edfdded9cdb1f881473ecf6ec6089e3df701e277fe6339ed8c35`.
Both root and `bins/fsgame.ltx` are identical, SHA256
`698e7904e568d372c293e0cb0c36a8350ce6e49e63ecba2263c7a873af3c2b5f`.
They map `$app_data_root$` to `$fs_root$/appdata` and `$game_saves$` to
`$app_data_root$/savedgames`. The installer also lists
`app/appdata/savedgames/`, `app/bins/XR_3DA.exe`, and the 1.4007 changelog.
Full 7 GB archive hashing/testing was not performed; selected extraction succeeded.

The [public install endpoint](https://playbound.club/api/games/stalker-lost-alpha/install)
still identifies 1.4007 and disables saves. The
[edition endpoint](https://playbound.club/api/games/stalker-lost-alpha/editions)
has only a virtual official edition. No separate edition write is needed.

The [community DC source mirror](https://github.com/tsnest/lost-alpha-dc-sources-master/tree/fbb61af25da7e722d21492cbaebd6670d84e211c)
corroborates `.sav` state and same-slot `.dds` thumbnails under `$game_saves$`.
`alife_space.h:22`, `alife_storage_manager.cpp:73` and
`console_commands.cpp:691-697` establish the payload. Its installer source
declares **1.4004**, so it is not asserted to be the exact shipped 1.4007 engine.
The shipped root above is independent evidence. Contemporary
[DC save-pair reporting](https://www.computerbase.de/forum/threads/stalker-lost-alpha-developers-cut.1679277/page-70)
corroborates the extensions; 1.4007
[engine logs](https://stalkermod.ru/forum/72-Lost-Alpha/71789-lost-alpha-vylety-i-ustranenie-tekh-problem?start=1540)
identify `appdata/savedgames/*.sav`.

The remaining blocker is concrete and reproducible. A nearest-ancestor
`fsgame.ltx` selector starting at `bins/XR_3DA.exe` chooses the **bins copy**,
yielding `bins/appdata/savedgames`. Existing `xrEngineLaunch.js` instead launches
from the package root; `GameLauncher` can also accept an explicit cwd override.
The diagnostic beside this report proves the mismatch with synthetic files.

Required capability before activation:

- Bind the effective launch cwd and filesystem-affecting arguments, or prove an
  equivalent standard-launch contract. Executable parent alone is insufficient.
- Validate package identity with a bounded marker such as `bins/XR_3DA.exe`,
  plus the **active** `fsgame.ltx`; reject symlinks at every component.
- Assert unique bounded alias definitions for `fs_root -> appdata -> savedgames`.
  Reject custom/external/traversal roots, malformed or duplicate aliases and
  unsupported filesystem overrides. An exact shipped hash is a conservative
  alternative once active-file selection is proved.
- Revalidate for backup/restore. Gate the new assertion capability so old clients
  return null; an unknown property on an existing ancestor selector is unsafe.
- Test duplicate markers, changed cwd/arguments/aliases, symlinks and selective
  SaveData roundtrips before release. Select only `*.sav` and `*.dds`; preserve
  `user.ltx`, logs, screenshots, cache and assets.

No unavailable-source or archive-access blocker is asserted. This review does
not activate custom roots, other Lost Alpha variants or Wine. Full receipts,
public snapshots and pinned source hashes are in the JSON companion.

## Completed capability and integration

`verifiedLaunchRoot.js` implements the requirements above. I integrated saveLocations, saveOperations, root-only assertions, actual prelaunch capture and fresh manual launch context; H integrated schema. New clients enforce the exact active config hash and helper-derived launch contract. Shipped 0.3.250 returns null. Custom cwd/arguments/config still fail closed. **24 focused tests passed**, including actual SaveData snapshot/restore/safety undo and staged config-change rejection. Offline wave/model validation and main syntax checks passed. `cloud-completion-lost-alpha.json` is ready for parent consolidation and next launcher release, not live-applied. The earlier diagnostic describes the rejected legacy selector, not the new capability.

Catalog notices were shortened to at most 300 characters for strict launchFixes Zod validation. Full scope, exclusions and source evidence above remain unchanged; no paths, payload filters or guards changed.
