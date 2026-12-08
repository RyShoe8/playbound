# Lost Alpha implementation coordination

J owns `verifiedLaunchRoot.js`, its tests and this game's wave/evidence. I owns
`saveLocations.js`, `saveOperations.js`, main/context integration; H owns schema.
Desktop chat messaging rejects sending to native ancestor and this session has
no exposed native agent messaging tool. This file is the concrete shared contract.

Selector: `{requires: 'verified-launch-root', path: {marker: 'bins/XR_3DA.exe',
config: 'fsgame.ltx', sha256: '698e7904e568d372c293e0cb0c36a8350ce6e49e63ecba2263c7a873af3c2b5f',
child: 'appdata/savedgames', maxParents: 1, launchContract: 'xr-engine-default'}}`.

`resolveVerifiedLaunchRoot(value.path, ctx)` returns directory/null. Before the
existing requires allowlist, dispatch this exact capability to the module.
Forward `verifiedLaunch` through saveLocations' pathContext. No fallback path.

Populate ctx.verifiedLaunch with `createVerifiedLaunchContext({executable,
gameSlug, args, cwd, platform})`, using authoritative resolved launch inputs.
It adds the same defaults and computes cwd using existing xrEngineLaunch helpers.
Only those defaults are accepted; custom arguments or cwd return null. Missing
args are unknown, never substitute [] unless authoritative settings prove empty.
Bind executable to the current selected edition. Manual restore must rebuild
from the same current launch settings, not last-play history or a guessed default.

`bindVerifiedLaunchRoot(rule, contextFor)` returns `{directory, assertCurrent}`.
Compose its assertion with Steam/other assertions in saveOperations and pass to
SaveData/CloudSaves for backup/restore, including safety snapshots. Fresh current
launch settings must be read by contextFor during revalidation. Capture launch
context for after-play and reject later divergence. A config hash change or
symlink introduced after staging must fail before destination mutation.

Completed integration: `steamAccountSaves.assertSaveOwnership` now invokes
assertCurrent independently of Steam owner and requires the callback for
filters with directory.requires=verified-launch-root. Production manual and
after-play context wiring is integrated; 24 focused tests passed.
SaveData/CloudSaves already call this shared boundary repeatedly; keep the root
assertion through filteredSaves staging/install and safety snapshots.

H: exact rule keys marker/config/child safe relative segments; lowercase SHA256
64 hex; integer maxParents 0..4; launchContract exactly xr-engine-default.
Outer capability exactly verified-launch-root, no nested capabilities. Old
clients return null. Existing shapes unchanged. Payload *.sav and *.dds only.
