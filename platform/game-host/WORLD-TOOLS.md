# Adding a world reader

The web and Electron panels share platform/public/library-owned/worldTools.mjs. The registry associates each canonical game slug with labels and a normalize function. Normalize into saved (ISO timestamp or null), warnings, markers and events. Markers use x east and y south on a 0–100 scale, plus name, type, group and details. Events provide group, message and at (source file time). Never substitute a file timestamp for the time of an individual event.

1. Implement a bounded, read-only parser under tools. Use the server UID, fixed filenames, size and count limits, no links, stable file validation and allowlisted output fields. Test truncated, malformed and cross-game input. Never send a raw save to a client.
2. Register the operation for exactly one game in customer-file-worker.mjs. Install modules via install-customer-runtime.sh. Keep the default stopped-room lock for new readers until concurrent reads have been reviewed. For an approved concurrent reader, reconstruct a fixed operation with no user-supplied path in customer-world-backups.py.
3. Add the reader key and result collections to src/lib/dedicatedHosting/worldPanel.ts. The website resolves the recipe after server:read_files authorization. The client only requests world-snapshot. Four reads per server per minute are allowed.
4. Add the adapter in worldTools.mjs. Both clients use the same World tab and renderer. Check the narrow layout, keyboard navigation, empty saves, scope and search with launcher/scripts/smoke/world-tools.spec.js.
5. Compare with a known save and known coordinates before claiming live validation. ARK currently handles ASE TheIsland v6–9 and v1 tribe records. GPS uses 50 + coordinate / 8000. Native tests use synthetic fixtures. Hibernation data, cryopods and Ascended are out of scope.

## Snapshot coverage

The dedicated room journal determines the game for save-summary. The helper strips the caller's body before invoking world-snapshot.py under the room UID. Keep ROOTS, the helper allowlist, worldPanel.ts and the shared profiles aligned. Test with python3 -I world_snapshot_test.py on Linux. Sample data validates formats and permissions, not compatibility with every engine release.

- Terraria uses a world-relative grid. Luanti, Project Zomboid and 7 Days to Die fit saved points to the panel. Copy coordinates returns game units. These views do not stream live player positions.
- Satisfactory, Mindustry, Valheim and Core Keeper supplement file listings with selected metadata. Other archive views show current files sorted by modification time. These are not restore points.
- Minecraft Java and Bedrock use a fixed level.dat read through the scoped file API. minecraftLevel.ts recognizes gzip big-endian and header-prefixed little-endian NBT respectively. Only selected fields leave the server.
- Server output filters operate on the already authorized log window. Counts represent matching lines and can overlap. No extra requests or persistent log storage are used.
