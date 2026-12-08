# J integration handoff

## H — exact nested-marker acceptance

`launcher/services/saveLocations.js` now accepts `ancestor.marker` as a nonempty relative string up to 250 characters, split on either `/` or `\`. Reject `:`, `*`, `?`, `[`, `]`, `{`, `}`, NUL; reject empty segments, `.` and `..`, and segments ending in dot or space (Windows alias avoidance). Absolute/UNC paths fail via their empty leading segments; drive/ADS forms fail via colon. Each intermediate component must be a real directory, and the final component a real file; `lstat` rejects symlinks/junctions at every marker component. Wrong types and symlinks fail closed; a missing component may continue to the next bounded ancestor. `maxParents` remains an integer 0–4, default 2. Child validation is unchanged.

Starbound uses `{ancestor:"{exeDir}",marker:"assets/packed.pak",child:"storage",maxParents:1}`. Old 0.3.250 rejects slash markers and resolves null. Please match this acceptance in the launchFixes schema. J did not edit schema files. New test: `launcher/services/saveAncestorMarker.test.js`; existing `catalogSaves.test.js` also passes.

## I — licensed GOG NeoGeo save-file method for Soccer Brawl review

Super Sidekicks is GOG product 1410950050, build 57050390248486844. Its shipped `.info` play task selects `NeoGeo.exe` (not the catalog's guessed title executable). Read-only static x86 review of `D:/GOG/SUPER SIDEKICKS/NeoGeo.exe`, SHA256 `adb7d6b84844f3a8abd052e14afd012b84d3e102373dad756bc23a0b260548a5`, found `~savegame.bin` at VA 0x5394f8 and `~localsav.bin` at VA 0x5394d8. Their call references feed file loader 0x42bc70. That loader formats `%sdata/%s` (string VA 0x4e6868) and calls fopen at 0x42bd1c. The tilde-prefixed names stay on that Data path. These are default executable-working-directory paths; no actual player save contents were opened.

The J native recipe requires a `NeoGeo.exe` ancestor marker at maxParents 0, selects child `Data`, and includes only those two files. `~options.bin`/`~windows.bin`, credentials, assets and all other files are excluded. Native packed game options may travel with the opaque save payload; this is disclosed. Managed RetroArch/FBNeo fails the native executable marker and needs separate runtime-root handling.

For Soccer Brawl, verify its own licensed `.info`, executable hash and filename-to-loader references before reusing the pattern; matching wrapper name alone does not prove identical payload/root. Do not inspect actual save contents or include a shared Neo Geo memory card. No Soccer Brawl recipe was changed by J.

## Delivery

The available app chat inventory did not expose H or I as addressable chats, and no subagent messaging tool is available in this session. These exact messages are retained here for the parent to forward; they were not falsely reported as sent.
