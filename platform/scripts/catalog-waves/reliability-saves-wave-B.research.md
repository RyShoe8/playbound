# Reliability saves wave B — research and guarded draft

Prepared 2026-12-07. This is **not applied** and is not a claim of physical gameplay testing. The pending wave file was not touched.

## Exact operations and verification gate

`reliability-saves-wave-B.json` contains three game operations adding four compatible profiles: Factorio on macOS/Linux, Stardew Valley on macOS, and Terraria on macOS. Each guards the complete live `fixes` value from the public install endpoint and writes only the schema-supported `launcherInstall.fixes` field, preserving every non-save fix. Every existing Windows value, including its verification text, is copied unchanged. The JSON evidence records URLs, fetch times, HTTP status and exact old objects. Offline validation rejected the deeper `launcherInstall.fixes.saves` path because `fixes` is a Mixed schema field; the final operations guard the full fixes object instead. A concurrent recipe change must cause rejection; refresh and review guards before any future use.

All four compatible profiles now carry accurate official-source/synthetic backup-and-restore verification text under the explicitly authorized community rollout. None claims physical gameplay testing. Stardew Linux is separated into `reliability-saves-wave-B-xdg-config.deferred.json`: **do not combine that file into the current rollout**. Its exact expected fixes are the output of compatible wave B, so it must follow B and a released signed launcher containing XDG_CONFIG_HOME support. Refresh and review that guard if the catalog changes meanwhile. Uncertain profiles remain withheld. No pending-wave edit or catalog application was performed.

## Campaign-only selections

- Factorio: `%HOME%/Library/Application Support/factorio/saves/*.zip` on Mac; `%HOME%/.factorio/saves/*.zip` on Linux. These are standard native locations only. Portable/custom `write-data` and Flatpak locations are excluded, along with config, credentials, blueprints and mods.
- Stardew Valley: `%HOME%/.config/StardewValley/Saves/*/*` on Mac. The farm-named XML file and `SaveGameInfo` are both retained, including the previous-day pair. Preferences and authentication files in the parent directory are outside the selection; only host saves carry multiplayer farm progress.
- Deferred Stardew Valley Linux: `%XDG_CONFIG_HOME%/StardewValley/Saves/*/*`, using `$HOME/.config` only when unset or empty. An absolute override wins before creation; an invalid override resolves to no save path, even with an existing fallback. Proton and sandboxed launchers remain excluded.
- Terraria: `%HOME%/Library/Application Support/Terraria`, filtered to `Players/*.plr`, `Players/*/*.map`, and `Worlds/*.wld`. Characters, explored-map state and worlds are separate required payloads. No whole-root backup: preferences, favorites, resource packs, Steam Cloud files and tModLoader saves are excluded. Backup copies are explicitly out of scope for this new narrow profile; the Windows recipe is not narrowed.

## Primary evidence

- [Official Factorio Wiki](https://wiki.factorio.com/Application_directory): User saves occupy saves under the macOS factorio Application Support directory or Linux .factorio directory. Save games are ZIP files; config, mods and player-data are separate. write-data and config-path can relocate data.
- [Developer website, multiplayer beta announcement](https://www.stardewvalley.net/stardew-valley-v1-3-beta/): The developer identifies ~/.config/StardewValley/Saves for Mac and Linux; error logs live separately.
- [Official wiki linked by developer website](https://stardewvalleywiki.com/Saves): Each farm folder has the same-named XML campaign file and SaveGameInfo; both are needed. Previous-day files remain inside that folder. Linux honors XDG_CONFIG_HOME with ~/.config default.
- [Re-Logic official Workshop guide, Leinfors](https://forums.terraria.org/index.php?threads/the-ultimate-guide-to-content-creation-and-use-for-the-terraria-workshop.100652/): Documents the macOS Terraria folder in Library/Application support, and native Linux ~/.local/share/Terraria. World files are in Worlds. Read successfully through public HTTP; web renderer could not open this page.
- [Official Terraria Wiki; indexed text](https://terraria.wiki.gg/wiki/Character): Characters are individual .plr files in Players; a character-named subfolder contains minimap data.
- [Official Terraria Wiki; indexed text](https://terraria.wiki.gg/wiki/Minimap): Exploration is character-specific .map data under the character subfolder, not part of the world file.
- [Official Terraria Wiki; indexed text](https://terraria.wiki.gg/wiki/World): Worlds are individual .wld files; only local world files are selected.
- [Official Terraria Wiki; indexed text](https://terraria.wiki.gg/wiki/Resource_packs): Documents XDG_DATA_HOME for ResourcePacks. This is evidence of configurable Terraria data roots, but alone does not prove override semantics for campaign files.
- [Developer Tynan posts in official support forum; indexed text](https://ludeon.com/forums/index.php?topic=28479.0): Developer explains Unity migration and legacy-folder compatibility; the proposed cloud paths were followed by a Linux regression report. This historical thread does not prove current root-selection semantics.
- [Official forum bug-report instructions; search-index excerpt only, direct HTTP returned 403](https://ludeon.com/forums/index.php?topic=58548.0): Mentions macOS Library/Application Support/RimWorld, but does not establish current Linux save-root precedence. Log-file paths are not accepted as save-path proof.
- [Official Vintage Story Wiki](https://wiki.vintagestory.at/VintagestoryData_folder): Linux uses XDG_CONFIG_HOME/VintagestoryData. macOS changes from .config to Library/Application Support at 1.21.0, with automatic migration starting 1.21.0-pre.2. Saves holds .vcdbs SQLite databases and possible -wal/-shm sidecars; Maps holds separate minimap databases.

Official wikis are identified as such; developer forum posts are distinguished from ordinary user replies. Third-party save-location sites, community mods, decompiled mirrors and log paths were not used to establish a new campaign path. Some official pages were available only in the search index; their evidence entries disclose that access limit.

## Held profiles and exact next requirements

### terraria / linux

Documented scope: Default ~/.local/share/Terraria; official material also names XDG_DATA_HOME for sibling data.

Campaign file candidate: `Players/*.plr, Players/*/*.map, Worlds/*.wld`. This is not an active recipe.

Did not verify primary-source XDG override semantics specifically for campaign paths. Do not infer campaign routing from the ResourcePacks path or tModLoader behavior.

Required next step: No new token needed if campaign XDG semantics are confirmed: existing XDG_DATA_HOME implementation supports absolute overrides and default root. Obtain developer documentation or shipped native code proving save-root selection, then validate the exact recipe.

### rimworld / darwin

Documented scope: Historical official support identifies ~/Library/Application Support/RimWorld; developer describes legacy-directory migration.

Campaign file candidate: `*.rws`. This is not an active recipe.

Current, version-specific root selection and complete save directory were not proven from official primary material. Community wiki and community logs were not promoted to primary evidence.

Required next step: First verify native game save-root semantics and .rws payload from current developer documentation/shipped readme or official code. If version/legacy-root dependent, add an explicit installed-version/root selector or validated chosen save root; never pick newest directory by guess.

### rimworld / linux

Documented scope: Not established from current official primary sources; historical cloud and log paths conflict.

Campaign file candidate: `*.rws`. This is not an active recipe.

No precise current campaign-root proof.

Required next step: Obtain current developer-owned path/format evidence, including XDG behavior and legacy precedence. Add XDG_CONFIG_HOME only if the game actually honors it; do not assume Unity conventions alone.

### vintage-story / linux

Documented scope: $XDG_CONFIG_HOME/VintagestoryData/Saves, default $HOME/.config/VintagestoryData/Saves

Campaign file candidate: `*.vcdbs, *.vcdbs-wal, *.vcdbs-shm`. This is not an active recipe.

XDG_CONFIG_HOME is implemented locally but unreleased; raw SQLite main-file-only copies can miss uncheckpointed campaign changes.

Required next step: Release the implemented XDG_CONFIG_HOME token with override-before-existence behavior. Snapshot only a quiescent game (including independently launched processes) or implement a coherent SQLite backup API; preserve necessary WAL consistency. Custom --dataPath and Flatpak need separately established roots.

### vintage-story / darwin

Documented scope: Before 1.21: ~/.config/VintagestoryData/Saves; >=1.21: ~/Library/Application Support/VintagestoryData/Saves; migration from 1.21.0-pre.2.

Campaign file candidate: `*.vcdbs, *.vcdbs-wal, *.vcdbs-shm`. This is not an active recipe.

A platform-only rule cannot distinguish installed versions when both old and new roots exist. A first-existing directory list can choose another installation’s saves. SQLite snapshot consistency also needs a closed-game guarantee.

Required next step: Installed-version-aware or validated active-data-root selection honoring --dataPath and migration. Do not use newest mtime. Add coherent SQLite snapshot/closed-process enforcement as above. Maps/*.db is separate explored-map data and is not claimed by a world-only profile.

## Validation

- Passed exact old-value guards and unchanged Windows objects for all three operations.
- Passed four synthetic path/filter/snapshot/restore checks, including safety snapshots and preservation of excluded preferences/auth-like fixture files.
- Four compatible profiles use accurate source/synthetic verification text. Stardew Linux remains in the separate deferred file, gated on client release and the post-B catalog state.
- Passed offline `parseWave` and `validateWaveValues` for all three final full-fixes operations. Initial sandboxed tsx startup failed at `uv_os_get_passwd`; this was a harness failure, not a wave validation failure.
- No DB access/writes, pending-file edits, game launches, physical play/save/restore tests, or deployment.

These tests exercised temporary fixture files on Windows. They establish recipe shape and filter behavior only; they do not prove that a real Mac/Linux game accepts a restored campaign.

## XDG_CONFIG_HOME follow-up

Added resolver support without game-specific conditionals. Tests cover unset and empty environment/context values, existing and missing absolute overrides, context precedence over environment, relative/invalid overrides, and fallback bypass prevention. The draft Stardew Linux profile is exercised with a synthetic farm snapshot and restore that preserves parent preferences; recipe removal and edition opt-out still resolve to no save path. No real game was launched. Validation: `node --test launcher/services/catalogSaves.test.js launcher/services/filteredSaves.test.js` passed all 20 tests; offline wave parsing/schema validation and Windows/guard invariants passed. No physical gameplay test was performed.

## Final split validation

Both wave files pass offline schema validation. Compatible B has three operations and four source/synthetic-reviewed profiles, with no XDG_CONFIG_HOME reference. The deferred Stardew Linux operation is guarded against the exact output of compatible B, not the earlier Windows-only observation. Windows profiles remain unchanged. Combined updater/catalog-save/filtered-save suites pass all 52 tests. No uncertain profile was promoted; no database or pending file was changed.
