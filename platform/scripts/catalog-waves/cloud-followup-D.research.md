# TR-D follow-up

Reviewed 2026-12-08. New files only; existing live TR-D and published evidence remain unchanged. Source/community review and synthetic transport tests, **not gameplay tested**.

## Actionable change: Sephiria

The [pinned native mod integration](https://github.com/0xMashiro/SephiriaEnhancements/blob/4731b5d5f01d68e227e303571c855f26a382ef3d/Diagnostics/SupportLogger.cs) builds its log directory from the game's `SaveData.CommonPath`. Its [same-commit documentation](https://github.com/0xMashiro/SephiriaEnhancements/blob/4731b5d5f01d68e227e303571c855f26a382ef3d/README.md) identifies system Documents as that base. This corroborates the [developer bug-report instructions](https://steamcommunity.com/app/2436940/discussions/1/592938395265684537/), providing a source-reviewed Windows recipe for `%DOCUMENTS%/Saved Games/Sephiria`. This evidence does not expose the proprietary writer implementation or prove migration/fallback ordering. The conflicting home-based layout is excluded, not searched opportunistically.

The [official Chapter 5 update](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1827626365768135) identifies `SLOTnTMP.sav` as mid-run saves. The existing profile-only policy omitted them. New Windows and existing macOS rules include exact `SLOT1.sav`–`SLOT3.sav` and `SLOT1TMP.sav`–`SLOT3TMP.sav`. The native mod also patches `SaveManager.LoadTMP`, corroborating ongoing use. macOS retains its prior home-based scope; Documents-based Mac installs remain excluded. Linux has no native build. Separate settings, logs, mods and dated backups are excluded; preferences embedded in progress travel with it.

One dotted save-only operation guards the entire prior TR-D Sephiria fixes value. Parent must verify that live value still matches before assembly. No unrelated game policy changes.

## New work on the remaining five games

- **Loria:** attempted anonymous retrieval of full app946660 and demo987650; both returned `No subscription`. The old developer-uploaded ModDB demo page returned403 through OS-trusted HTTP; the old official website failed DNS. The public Linux announcement confirms a native release but does not resolve the known literal-backslash profile writer defect. Need current native managed assemblies and Unity metadata to verify writer behavior and Mac root precedence. A Windows path or generic Unity convention alone is insufficient. No broad native profile added.
- **Solarus DX:** reviewed current save-operation routing. The catalog's external website URL binds neither the selected engine nor the selected quest. Existing `verified-launch-root` uses the `xr-engine-default` contract and cannot be repurposed as proof of Solarus behavior. Required binding: actual engine build/version or digest; actual quest/archive and `write_dir`; effective arguments/CWD and root overrides; fresh rechecks before mutations. The engine2.1.4 source is available, but does not prove an arbitrary externally installed runtime uses those rules.
- **TUNG:** anonymous app4341400 package retrieval returned `No subscription`; game-specific public save discussions produced no matching results. Need shipped SaveGame slot literals and actual Unreal project root to distinguish progression from preferences. No guessed project folder added.
- **IronWolf:** anonymous non-VR app2530670 retrieval returned `Missing configuration`; no corresponding local package was found in inspected game/Steam directories. Need this edition's assemblies to prove mission-state persistence or absence. VR app552080 and unrelated WolfQuest Ironwolf modes are not evidence for it.
- **Unfortunate Spacemen:** additional developer2020 support explicitly describes local/cloud progression, but predates1.6's Steam Stats migration. Anonymous app408900 retrieval returned `No subscription`. Remaining local payload authority and suffix encoding are still unproven. The parent's new external-account selector currently appends SteamID64 as a directory under LocalLow. That does not select `PlayerProgression_<identity>.sav` files under LocalAppData. If the writer proves this filename ownership, the needed extension is an exact account-bound filename filter with owner metadata, namespacing and identity rechecks, not a wildcard. Do not implement it until the suffix/contents are established.

These are package-access or runtime-binding blockers after additional attempts, not claims that the games lack durable saves. Parent-side retrieval of the free packages would unblock static inspection. SteamCMD was used only as an anonymous downloader in an isolated temporary tree; no game installer/game execution, credentials, personal saves, DB access or runtime edits.

## Actual validation

- `node --test launcher/services/cloud-followup-D.test.js`: **3 passed**, including real SaveData snapshot/restore on simulated Windows and macOS contexts. Redirected Documents is honored; existing alternate roots cannot steal selection; settings remain local; profile/TMP companions restore together; edition isolation, disabled/removed policies and native/Wine rejection checked.
- `npx tsx scripts/catalog-waves/cloud-followup-D.validate.ts`: validates the exact guarded operation and both prior/new `launchFixes` values offline. No database access.

Detailed sources, anonymous retrieval results, per-game outcomes and exact parent requirements are in `cloud-followup-D.research.json`.
