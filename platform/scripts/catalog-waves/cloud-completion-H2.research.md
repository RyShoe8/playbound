# Cloud completion H2: Quake progression projection

Prepared only: no database or pending-file writes. Source-reviewed community rollout, **not gameplay tested**. This requires new launcher capabilities for functionality; the selector shape makes older clients fail closed rather than copy full config files.

## Exact recipe and release gate

`directory: { requires: "quake-cvars", path: "%APPDATA%/OpenArena/baseoa" }` with exact file `q3config.cfg` and `quakeCvars: [{ file: "q3config.cfg", names: [...] }]`.

The seven names are `g_spScores1` through `g_spScores5`, `g_spAwards`, and `g_spVideos`. Scores are per-skill best finishes; awards are accumulated medals; videos track unlocked tiers. Skill selection, controls, display, names, passwords, server addresses and custom variables are excluded.

Only default Windows OpenArena is enabled. Native macOS/Linux and Windows/Wine mapping are not inferred. Custom `fs_homepath`, non-baseoa mods and OmegA are excluded.

## Projection and restore contract

Only explicit allowlisted seta values transfer. Existing unselected lines, controls, password cvars, bindings, comments and legacy bytes are preserved locally. Incoming absent cvars preserve existing values. Explicit empty strings reset progress. No engine commands are executed.

Generated-config subset: blank/comment lines, unbindall, bind, set/seta/sets/setu; allowlisted keys must use seta. Reject duplicate selected names case-insensitively, chains, unknown commands, malformed quotes, block comments, control bytes, non-ASCII selected values and files over 1 MiB. Custom scripts need manual reconciliation; no silent fallback. Selected values must be quoted. Valid configs without progress produce no save, allowing restore into an existing settings-only destination.

Stage every projection and destination merge before mutation; rollback retains complete local config if installation fails. Safety snapshots contain projected progress only.

No downloaded config commands are evaluated. Progress is re-projected before restore. Destination byte sequences outside replaced progress lines survive, including legacy encoded names, comments and line endings. Missing incoming keys retain destination values; explicit empty strings clear progress.

## Edition and wave integration

H2 includes explicit guarded OmegA saves:false. This duplicates H initial barrier intentionally so standalone H2 cannot enable parent inheritance. Integration must coalesce the duplicate with H (or refresh/remove an already-applied identical barrier after inspecting public edition state). Do not omit the barrier unless already present.

## Reusable JSON field integration

The same snapshot/stage/merge transaction supports `jsonFields: [{ file, fields: [{ path: ["literal", "key"], type: "number" | "boolean" | "string" }] }]` behind `directory: { requires: "json-fields", path: ... }`. F owns the strict JSON transformer. Whole objects/arrays and wildcard paths are not allowed. Destination credentials/settings and large numeric identifiers remain unchanged. Rule paths cannot overlap or use prototype keys.

The platform capability selector accepts exactly `native-runtime`, `quake-cvars`, or `json-fields`; nested wrappers are rejected to match the parent resolver. The platform ancestor marker matches J: slash or backslash segments, bounded to 250 characters; no empty/dot/dot-dot segments, colon, wildcard/bracket/brace/NUL characters, or trailing dots/spaces. Exact ancestor child `.` is allowed; other dot segments remain invalid. J owns corresponding resolver traversal checks.

## OpenCiv3 default-scope review

No standard OpenCiv3-owned save root exists. Default save dialog is Util.Civ3Root/Conquests/Saves; root comes from settings, CIV3_HOME, registry, then first Steam child with civ3id.mb. It is an external Civ3 installation, not OpenCiv3 installDir. User may browse elsewhere. Guessing a fixed Steam game-name path violates source precedence.

A configured external-root resolver respecting precedence or explicit chosen save folder is required; narrow *.json payload only after ownership is established. Existing display fix preserved.

## Evidence

- [ui_main.c](https://raw.githubusercontent.com/OpenArena/gamecode/5478aad23b12857d265103f6aa2f5258c78799c8/code/q3_ui/ui_main.c): Lines 229-235 register the seven allowlisted cvars with archive flags.
- [ui_gameinfo.c](https://raw.githubusercontent.com/OpenArena/gamecode/5478aad23b12857d265103f6aa2f5258c78799c8/code/q3_ui/ui_gameinfo.c): UI_SetBestScore writes g_spScores1..5; UI_LogAwardData writes g_spAwards; UI_ShowTierVideo writes g_spVideos; UI_NewGame clears those seven. Skill, controls, player name, passwords and arbitrary variables are not progression payload.
- [FAQ](https://openarena.fandom.com/wiki/FAQ): Community documentation establishes Windows APPDATA/OpenArena/baseoa/q3config.cfg default and custom fs_homepath override. Default scope only; no host-based native path guessing.

OpenCiv3 tagged source: [source 1](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/Game.cs), [source 2](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/Util.cs), [source 3](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/UIElements/Civ3FileDialog.cs), [source 4](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/QueryCiv3/Civ3Location.cs).

## Validation

Quake integration tests cover snapshot secrecy, destination merge, safety snapshot undo, malformed/ambiguous rejection, missing progress, rollback, all seven H2 keys and edition override. Platform schema tests cover capabilities, typed JSON leaves and nested marker constraints. Final focused run: **29 tests passed** (17 filtered-save integration tests and 12 JSON module tests). Platform schema: **18 passed**. Legacy SaveData and CloudSaves suites: **28 and 14 assertions passed**. Offline H2/F2 schema validation accepted **2 and 1 operations** respectively. Shared code is stable for parent full checks.

## Bounded-read and JSON API integration

Projection reads now use a capped file-handle buffer (limit + 1), regular-file and identity checks, O_NOFOLLOW where available, post-read bounds/size/mtime checks, and guaranteed handle closure. The growth-race test verifies both Quake and JSON reject oversized input without creating an artifact. Snapshot byte counts explicitly match projected output.

F’s strict default API remains unchanged. Snapshot callers explicitly opt into `projectJsonFields(source, rule, { allowEmpty: true })`; only a valid document with zero selected leaves returns null. This lets a fresh settings-only destination receive cloud progress without copying credentials into a safety snapshot. Malformed data and wrong types still fail.

OpenCiv3 remains the exact external-root/selected-folder blocker above; no fixed path can honor the inspected precedence. This secondary research does not block releasing the reusable capabilities or H2.
