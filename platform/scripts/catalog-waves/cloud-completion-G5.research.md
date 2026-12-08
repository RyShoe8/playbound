# G5 final edition source review

**Review complete; no activation operations are supported by the current routes.** All three editions already publish `saves:false`; those exclusions remain unchanged. These games have durable local progression. They are not provider-managed and are no longer classified as unreviewed. Thirteen tests pass, including false-override resolution on Windows, Linux and macOS. Source/static review only; not gameplay tested.

## Stronghold Crusader HD / ucp3-playbound

The live catalog installs **UCP3 GUI v1.0.20**, executable hint `ucp3-gui`, and asks the player to select a copied Crusader installation. [Pinned GUI source](https://github.com/UnofficialCrusaderPatch/UCP3-GUI/tree/299673e2b78181db0abcfcef06efd85ff1f618ea) stores a separate chosen game path, `gameDataPath`, custom launch arguments and environment, then launches the game separately. [Pinned framework code](https://github.com/UnofficialCrusaderPatch/UnofficialCrusaderPatch3/blob/284b396b82d70302852eeffe3cb54622ca5b14b7/content/ucp/code/fixes/gamedatapath.lua) applies `--ucp-game-data-path` in memory. The framework pin is review evidence, not a claim that GUI1.0.20 pins that framework version.

The installed licensed stock GOG readme confirms Documents/Stronghold Crusader/saves/*.sav for ordinary HD, and the binary contains configpath.txt. [Firefly documents a configurable data-root override](https://firefly-studios.helpshift.com/hc/en/9-stronghold-crusader-legacy-hd/faq/279-cannot-load-or-save/). Neither establishes which game/profile the GUI actually launches. Copying the default Documents folder could target a different installation, and GUI exit does not establish that its child game is closed.

**Required implementation:** bind selected game executable/build and child process; capture effective final data path, accounting for UCP arguments and configpath behavior; recheck that binding during restore. Then apply a narrow .sav-slot profile with matching preset/content. Do not back up GUI preferences as campaign progression. Current scope is the Windows game route; Linux GUI availability is not a native game-save claim.

## Stronghold Crusader HD / stronghold-europe

The live manual route pins no package, version or executable. The [official project index](https://www.moddb.com/mods/stronghold-europe/downloads) offers distinct branches: [HD1.5.6](https://www.moddb.com/mods/stronghold-europe/downloads/stronghold-europe-hd-v15-beta), based on CrusaderHD1.4, and [3.0 RC](https://www.moddb.com/mods/stronghold-europe/downloads/stronghold-crusader-europe-30), which identifies different theater/classic executables and UCP2.14 modifications. The ordinary installed GOG binary is not either modified runtime.

**Required implementation:** select and pin the actual Europe package and executable mode, inspect its shipped save-root/configpath behavior, then bind that effective root to the edition. If a build shares the stock save namespace, model the shared ownership explicitly. A generic selector cannot infer which unselected artifact was installed. Direct ModDB retrieval returned403, but primary project pages were successfully read through browsing; the blocker is package/runtime ownership, not merely unavailable documentation. No native Unix profile is established.

## Thief Gold / the-black-parade

The live route explicitly installs through AngelLoader. [Pinned AngelLoader v1.12.2 source](https://github.com/FenPhoenix/AngelLoader/tree/9e5d3550db6fb5032bc93ee3d9a6e14b73dbc818) resolves `fm_path` and computes mission saves from **FM installation base + selected InstalledDir + saves**; the fallback base is the game's FMs directory. Uninstall can move save data into a separately configured loader backup location. [The mod's own page](https://www.moddb.com/mods/thief-the-black-parade) names supported mission loaders. Shipped NewDark selector API documentation also confirms that the active mission can be chosen at runtime rather than fixed by the game installation directory.

**Required implementation:** capture actual NewDark executable, effective fm_path/selection, exact Black Parade installed directory and archive/version, plus closed-game lifecycle. Recheck them before restore; install matching mission content before mapping a fresh restore. A reusable effective-FM selector is feasible, but the current catalog cannot supply its runtime binding. Never pick a wildcard/newest mission folder, inherit base-campaign SAVES, or treat loader backup archives as the active save directory. Windows only until Wine runtime/prefix ownership is established.

## Artifacts and validation

`cloud-completion-G5.research.json` records the three exact current installConfig guards, pinned primary-source URLs/SHA-256 receipts, installed static artifact hashes, platform limits and precise requirements. `cloud-completion-G5.test.cjs` passes **13/13**. No wave is emitted because no save-field mutation is justified; an empty apply wave would not close these ownership gaps.

No inventory, pending file, DB, main/core routing or Luanti files changed. No game/installer executed and no private player save content read. This completes research, not catalog cloud coverage.
