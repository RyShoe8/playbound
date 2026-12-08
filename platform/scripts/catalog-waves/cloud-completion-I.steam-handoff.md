# Save ownership and verified-root integration: parent/H handoff

Implemented: steamAccountSaves, saveLocations selectors, SaveData metadata/namespace enforcement, CloudSaves transport/namespace enforcement, saveOperations controller, verified-launch-root dispatch/binding. Main.js and services/main/processes.js integration completed under the subsequent explicit authorization. H schema now accepts steamAccount and exact ancestor child dot. J owns verifiedLaunchRoot and Lost Alpha schema/evidence.

## Main integration complete

All seven saves IPC channels now delegate to one saveOperations controller behind trusted-sender validation, the existing reporter and save guard. Edition null is normalized to official; restore requires an ID. The old account-blind sync bookkeeping is removed. Manual snapshot/restore/upload/download refresh the base catalog and edition overrides before resolution, persisting null/false revocations. Offline retains the last successful override, including revocation. A successful full install response with no fixes clears cached base fixes.

`spawnTrackedExe` is async and awaits capture before every actual GameLauncher.spawnGame call. It passes the resolved executable, exact argv, effective cwd and selected edition. Normal play, direct callers, Java/elevation retries all use this boundary. `sendGameExited` forwards the tracked edition and controller to processes.snapshotSavesAfterPlay, which invokes afterPlay under the existing guard/reporter. It never reselects the game summary edition or captures a fresh account after exit.

`processes.saveContextFor` builds verifiedLaunch through saveLaunchContext/ J's createVerifiedLaunchContext. Prelaunch inputs are authoritative resolved values. Manual operations and revalidation rebuild from current installed edition and available catalog args/connectArgs plus applicable catalog argument fixes. Missing catalog or unresolved supplied args stay unknown; known ordinary Play defaults may explicitly yield []. Custom XR arguments or cwd fail closed. No last-play history is used to authorize manual restore. Missing editions never borrow another edition's executable.

Steam, verified-launch-root, effective-retroarch and luanti-worlds contexts are pinned at launch. Ordinary games retain exit-time roots, unsupported/no-saves results and existing behavior. A known revocation or changed filter at exit cannot reuse the stale captured recipe. Assertions remain synchronous at mutation boundaries; prelaunch capture is awaited, ready for F's asynchronous resolver integration.

Actual-source VM routing/lifecycle tests cover seven IPC delegations, trust rejection, awaited capture, effective edition, real SaveData verified-root roundtrip, changed current launch settings, explicit saves:false/deleted overrides before first manual restore, virtual base inheritance and offline cache behavior. Full launcher suite: 1,116 passed, 0 failed, 0 skipped. Targeted ESLint passed. The sandbox-only .NET network test failure passed on the authorized unrestricted rerun. Source/synthetic verification only; no gameplay claim.

## Ownership and server contract

Only config/loginusers.vdf identity metadata is read, bounded to 512 KiB; exactly one MostRecent account, no timestamp guessing. This is the last-selected account, not proof of online authentication. lstat/open/fstat/postread consistency and ancestor checks reject replacement and links. No credentials or actual player profiles were read in research/tests.

`storageEditionFor` is a PRIVATE storage namespace: steam-appId-accountId-SHA256(edition)[0:20]. Actual catalog edition remains unchanged in context/snapshot metadata. Names fit the server's 64-character route regex. Actual server GET/POST/download route tests verify acceptance without catalog lookup and exact account+edition list/prune/download prefixes. Server user quota remains shared. Missing/mismatched archive owner fails before safety snapshots/live writes; legacy unowned saves never auto-migrate. Another account's timestamp cannot mark this account synced.

For RoR2: Windows Steam client app632360/remote/UserProfiles/*.xml; Alloyed Collective DLC2781620 uses base app632360, separate edition storage. Embedded preferences restored only by explicit restore; Steam credentials/config/remotecache/logs excluded. Epic, portable guesses, mod-managed data, Wine/native Unix not selected. Old clients return null for unknown selectors. I2 is prepared, not applied; requires the next launcher release and catalog apply.

## H boundary edits and race verification

I added optional fourth `assertCurrent` callback to H-owned `restoreFiltered` by user request. It runs after staging and immediately before live mutation boundaries, with rollback on failure. All three SaveData restore paths pass generic assertions and check before each rename; account changes mid-install roll back to the original files. Root-only callbacks run independently of Steam owner. A verified-launch-root filter requires a callback. Safety snapshots receive the same callback.

Latest post-race run: 48 tests passed across verifiedLaunchSaveIntegration, steamOwnershipRelease (including H's three independent staging-race tests), steamSaveIntegration, filteredSaves and saveJsonFields. Focused earlier I/I2+Steam run: 46 passed. Real server contract: 2 passed. Both I/I2 schemas passed offline (10+2 operations). Synthetic/static source review only; not gameplay tested. No database, pending/inventory writes, binary release or commits.

## Final Luanti integration pass

Actual main IPC handlers now exercise the real SaveData/CloudSaves services through G's sanitized adapter in `launcher/services/main/luantiIpcIntegration.test.js`. Local snapshot/restore and cloud upload/download preserve live auth/settings, exclude credentials from transport, reject running worlds and revalidate launch bindings. Synthetic executable hash verification is explicitly mocked only in this integration fixture; G/H independently cover real build identity validation. Dynamic `--name` is accepted as a non-root argument and omitted from root identity; unknown root/config flags and duplicate flags still fail closed. The directory-only Luanti descriptor now dispatches to its adapter rather than generic file-filter validation. H safety tests pass after G fixes. Final full launcher suite: 1,116 passed, no failures/skips; targeted lint passed. I/I2 strict nested schema validation passed (12 operations). Source/synthetic only, not gameplay tested. No catalog apply or binary release.

### Transport and guard proof

`launcher/services/main/luantiIpcIntegration.test.js` uses actual `createCloudSaves`, its real `withSaveData` rebinding, and actual main IPC handlers. Only network/archive codec and synthetic executable identity are substituted. It inspects the uploaded remote object, verifies SQLite progress/projected metadata with no auth DB/config/credential sentinel, deletes the local uploaded snapshot, downloads/extracts remote bytes, and verifies restored bound-world progress with live auth/settings preserved. Archive, GET and extraction counters each equal one. The real `saveOperationGuard` rejects all six Luanti edition mutations and new launcher play while transport is paused.

Main `withClosedWorlds` relies on that outer slug-level guard across the entire mutation/transport; it does not acquire a separate mutex. All six recipes use the same `luanti` game slug. External process checks reject observed or uncertain activity and are repeated during work, but are not absolute OS ownership or a lock preventing an unrelated external process from starting between checks. Source/synthetic proof only; not gameplay tested.

### Edition isolation regression — resolved by G runtime binding

G now derives selectedGameId from actual --gameid arguments and threads it through adapter snapshot/restore inventory. The two-game actual CloudSaves transport test passes: selected local/remote snapshots omit the other game, ordinary local/cloud restore preserves its bytes, and a foreign incoming world rejects before either world's live data changes. All later assertions now execute and pass. No catalog shape change.

Final bounded rerun: 25 passed, 0 failed, 0 skipped across actual Luanti cloud IPC, main routing/lifecycle, H save-routing review, H Luanti safety review and Luanti runtime binding. Source/synthetic only; not gameplay tested. No additional feature work or catalog changes in this pass.

### Final bounded process-probe optimization

Main Luanti closed checks use reusable `probeWindowsImages`: one fresh `tasklist.exe /FO CSV /NH` capture for all four exact image names per assertion, with a 1-second timeout and 4 MiB output bound. Exact case-insensitive CSV image matching excludes substrings and other columns. Missing, malformed, truncated, timed-out or failed captures are uncertain and therefore reject save access. No result caching and no removal of per-boundary checks. Process probes remain observations, not OS ownership locks. Targeted helper, actual cloud IPC, main routing and H safety tests: 13 passed; targeted ESLint passed.
