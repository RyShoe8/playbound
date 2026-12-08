# Reliability saves wave D — blocked research

No recipe met the requested evidence and account-isolation requirements. The companion wave is deliberately `{ "id": null, "operations": [] }`, the catalog validator's empty-wave format. It must not be presented as four newly supported games.

The companion research JSON preserves timestamped public `/api/games/{slug}/install` responses, per-game findings, rejected assumptions and concrete unblock requirements. All four endpoints returned `fixes: null`; their save fields are absent, not explicit `false`. None supplied a version label. No database was consulted or changed. No pending wave was edited and no commit was created.

## Core Keeper

The [developer FAQ](https://steamcommunity.com/app/1621690/discussions/0/758430465206037848/) establishes Steam-account-specific Windows and Linux roots. It does not establish the GOG/offline root needed for this GOG-linked catalog entry or a complete settings-free progress allowlist. The resolver cannot bind an active account. Selecting the newest numeric directory, scanning every account, or assuming account `0` would violate isolation. Native macOS support must not be inferred.

## Don't Starve Together

[Klei's diagnostic guide](https://support.klei.com/hc/en-us/articles/360029881191-Logs-and-Useful-Information-for-Bug-Reports-for-Don-t-Starve-Together) distinguishes numbered-owner local clusters from cloud archive layouts on all three desktop platforms. [Klei's server options](https://support.klei.com/hc/en-us/articles/360029556192-Dedicated-Server-Command-Line-Options-Guide) document configurable roots and authentication tokens. Copying all Klei data or whole cloud archives is not a credential-free progress recipe. Active-owner binding, exact session/index dependencies and consistent restoration of both shards remain unresolved. Do not substitute dedicated-server defaults for client-hosted saves.

## Risk of Rain 2

The [community path reference](https://www.pcgamingwiki.com/wiki/Risk_of_Rain_2) is retained only as a research lead. Searches of publisher/developer support did not establish an official versioned profile schema or complete root contract. Steam client userdata must not be confused with an alternate game library. Account selection, preference-bearing profile fields, and persistent unlocks versus resumable runs need proof. No portable/emulator path or mod-based save support is proposed.

## Starbound

The [official recovery guide](https://playstarbound.com/broken-saves/) proves paired player and ship files under Steam's `storage/player`, including numbered backup copies. The [official FAQ](https://playstarbound.com/faq/) confirms legitimate direct-download distribution, but this does not prove the current GOG package's storage mapping. The catalog executable is under `win64`; blindly appending `storage` to its directory is unsafe. A verified root anchor, complete universe/companion file inventory and ownership policy are still required. The two researched player/ship patterns in the JSON are explicitly incomplete and inactive.

## Validation and next gate

Verification is source review and local structural checks only. No game installation, playtest, synthetic backup/restore, or cloud round trip occurred. No `verified` claim was added to the catalog. The JSON includes wording for a future source/synthetic-only claim, conditional on actually passing those tests.

Before promotion: establish the exact licensed version/store layout and account or installation ownership; prove every included file is needed progress and exclude settings/credentials; run synthetic backup and restore checks covering unrelated-file preservation, multiple accounts and missing roots; disclose exclusions; and refresh the public expected values. Preserve every existing platform and unrelated field. Keep client capability release gates separate from gameplay validation.

Final checks passed: production `parseWave` accepted the inactive wave; JSON assertions confirmed four captured `fixes: null` responses and four blocked proposals. The `tsx` runner failed at startup (`uv_os_get_passwd` ENOMEM); Node 24 native TypeScript stripping successfully ran the production validator instead. No database connection was made.
