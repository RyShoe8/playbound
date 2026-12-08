# F2: BombSquad selective JSON progress

Prepared, **integrated locally and awaiting catalog application and a compatible launcher release**. The historical `.deferred.json` filename is retained for traceability. No game binaries or shipped scripts were executed; no personal save contents were inspected. The initial pure-transform tests were followed by actual temporary-file SaveData integration checks; neither establishes gameplay testing.

Parent verification: the combined filtered-save/JSON/native/ancestor run passed
46 tests. This includes all 74 BombSquad mappings through SaveData, credential
exclusion, preserved large destination IDs, capped reads during growth races,
and rollback after a staged replacement failure. H integrated the schema and
resolver gate. The assembled release wave includes this reviewed operation.

## Exact source and payload

The exact catalog Windows 1.8.11 archive was downloaded and statically extracted. Its SHA-256, byte length, shipped file hashes, and precise campaign/level mapping are in `cloud-completion-F2.research.json`. The origin's expired TLS certificate required a single public-download certificate-check exception; no credentials or persistent trust settings were involved. The artifact is from the official build URL, but transport authentication was unavailable for that download. Official GitHub v1.8.10 source independently corroborates the field writers. Public source is the BallisticaKit variant, so its directory name must not be copied into a BombSquad recipe.

- Shipped `bascenev1/_campaign.py`, lines 91–97: config nesting is `Campaigns` → campaign name. Its statically declared `Campaign`/`Level` calls identify the 37 names in the JSON evidence.
- Shipped `bascenev1/_level.py`, lines 219–233: `Complete` is a boolean and controls level completion. Lines 266–276: `Rating` is numeric, updated as the maximum achieved rating. Lines 278–291 identify the per-level config dictionary.
- Each exact built-in level gets two scalar selectors: `["Campaigns", campaign, level, "Complete"]` and `["Campaigns", campaign, level, "Rating"]`. There are **74 selectors**. No wildcard or entire-object selectors.
- `High Scores` is a separate versioned dictionary; it is deliberately excluded. So are campaign `Selection`, achievements, account data, player profiles, purchases, credentials, settings, and mod-defined/dynamically added levels. This is completion/rating recovery, not a claim of full account or score-history migration.
- Windows root: official Windows platform code obtains `FOLDERID_LocalAppData`; the shipped executable contains its `\BombSquad` suffix at offset `0x472488`, distinct from the public SDK's `\BallisticaKit`. Shipped `baenv.py` line 253 reads `config_dir/config.json`. The prepared path is `%LOCALAPPDATA%/BombSquad/config.json`.
- Only the default Windows root is promoted. Custom config-dir arguments are excluded. Linux/macOS stay false; no native-runtime wrapper is necessary for this Windows-only follow-up.

Primary corroborating sources and pinned URLs are recorded per file in the JSON evidence. The current public install endpoint was reread to construct the exact `launcherInstall.fixes` expected guard. F did not change BombSquad, so F2 does not depend on applying F first.

## Integration contract for parent / Hagent

New pure helper: `launcher/services/saveJsonFields.js`. Its only exports are:

```js
MAX_JSON_BYTES // 2 MiB
validateJsonFieldRule(rule) // throws on invalid/ambiguous rules
projectJsonFields(sourceTextOrBuffer, rule) // sanitized UTF-8 JSON string
mergeJsonFields(destinationTextOrBufferOrNull, projectedIncoming, rule)
```

Catalog shape (complete mapping is in the deferred wave):

```json
{
  "directory": {"requires":"json-fields", "path":"%LOCALAPPDATA%/BombSquad"},
  "files": ["config.json"],
  "jsonFields": [{
    "file":"config.json",
    "fields":[{"path":["Campaigns","Easy","Onslaught Training","Complete"],"type":"boolean"}]
  }]
}
```

1. **Schema and rule validation:** support `path.jsonFields` as an array of exact file rules. Require the `json-fields` directory capability gate. Each file must be literally present in `files`, with no file glob or duplicate/case-colliding transformed filename. Reject overlap with XML/Quake/other transforms. Delegate each rule to `validateJsonFieldRule`: maximum 256 scalar selectors, exact case-sensitive path segments, depth ≤8, types `boolean`, `number`, or `string`, and no duplicate/prefix-overlapping paths. Unknown options, wildcards, traversal and prototype keys are rejected.
2. **Resolver/release gate:** recognize `requires:"json-fields"` only when the entire copy/restore integration is available. Older resolvers do not understand that selector and resolve null. Do not unwrap it or provide an ungated fallback. Native Unix additions, if later verified, must also enforce actual native runtime; they are not included here.
3. **Backup and cloud upload:** bounded-read the file and call `projectJsonFields` before writing the snapshot. Snapshot artifacts and safety snapshots must contain only projected fields, never the raw config. Use actual projected bytes for snapshot size/accounting. The helper bounds inputs/outputs, but callers must also read at most `MAX_JSON_BYTES + 1` bytes rather than allocate an unbounded file before calling it. Retain the existing ancestor/file symlink and traversal checks.
4. **Restore staging:** validate/project incoming snapshots, then call `mergeJsonFields` against the current destination **before moving any live file**. The helper itself rejects incoming extra fields; callers may intentionally sanitize a legacy input by projecting it first. A genuinely missing destination is `null`; unreadable or malformed destinations are errors, not missing files. Stage the merged result into the existing transaction. Never copy the projected payload straight over the live config.
5. **Preservation and rollback:** unselected live tokens remain byte-for-byte intact (including whitespace, escaped keys, credentials and large numeric IDs). Missing incoming leaves preserve existing progression; explicit false/zero values restore resets. If an incoming snapshot omits a transformed shared config file, preserve the live file rather than treating it as a deleted save. Safety snapshots are projections; recovery merges them into the then-current destination so credential rotations and preference edits survive. Immediate transaction rollback may use the original raw file in a local rollback area, but must never upload that area or expose it as a cloud snapshot.
6. **Fail closed:** duplicate keys (including escaped aliases), prototype keys, incompatible ancestors/types, invalid UTF-8, malformed JSON, excessive depth/node count and unsafe selected numbers throw generic errors without save contents. No allowlisted values throws a distinct generic no-progress message; do not fall back to whole-file copying. Parsing accepts unselected large numeric tokens without rounding because destination rendering patches selected token spans only.
7. **Required integration verification:** use real temporary-file SaveData backup/restore, malformed incoming/destination cases, symlink rejection, rollback after a staged replacement failure, absent destination, cloud artifact exclusion checks, changed destination credentials and old-client gate resolution. Only then mark the capability released and consider applying F2. This agent did not edit `filteredSaves.js`, `saveLocations.js`, schema, pending inventory, or main.

## Validation

`node --test launcher/services/saveJsonFields.test.js`: 12 tests cover all 74 mappings, credential exclusion inside selected level objects, destination byte preservation, missing paths, explicit resets, reversible projections, malformed/duplicate/prototype keys, schema conflicts, bounded UTF-8/depth/node handling and string/scalar type restrictions. No SaveData integration or gameplay verification is claimed.

## Other assigned classifications

**ANEURISM IV:** client progression is server-managed. No hosting change is required for the client cloud-save catalog. Remote worlds are not client save files. Local dedicated/listen-server backups are a separate hosting feature and should not block this client classification.

**Deadeus / RetroArch handoff:** before a safe per-ROM recipe, the launcher must supply the actual ROM basename and selected core, then resolve `savefile_directory` and `savestate_directory` after base, core, content-directory and per-content overrides, including sort-by-core/content-directory options. Alternatively pin per-game roots and migrate existing saves without deleting the old copies. Select only that ROM's battery save and compatible core/version state files. Exclude the shared emulator config, account/RetroAchievements credentials, other ROM saves and BIOS. Current `retroArchLaunchConfig.js` sets system/config roots but does not pin those save/state directories. This is an effective-path/ownership gap, not a need to copy the shared runtime or a missing web source.

Final checks: helper tests **12/12**, combined F + F2 tests **23/23**, offline wave parser and current model-schema validation passed. Model-schema acceptance does not establish runtime transform support; integration/release remain required.
