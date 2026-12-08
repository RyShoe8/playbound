# Catalog download repairs — 2026-12-08

Scope: the nine reported failures other than Ryzom. Ryzom remains unchanged during its upstream security-incident outage.

## Verified downloads

- Blacklist: replace the dead public Blob URL with the existing private-S3 gateway URL; the archive matches the publisher byte-for-byte.
- Genshin Impact: replace the dead HoYoPlay hostname with the executable linked by the official HoYoPlay configuration. Range response and executable signature verified; installer not executed.
- Seven Aleph One scenarios: replace nonexistent GitHub repositories with verified project/community downloads. Complete ZIP CRC checks and SHA-256 hashes passed for Excalibur, Eternal, Phoenix, RED, Rubicon, Tempus Irae Redux and Pathways.

Evidence and exact old/new values are under `platform/scripts/catalog-waves/download-repair-*` and the one-use pending catalog wave. No game packages were uploaded to Blob. No Ryzom fields or publication states are changed.

## Install and launch repair

All seven scenario records referenced a nonexistent `alephone` base game. The targeted wave changes these records to the existing Marathon 2 engine installation. Their scenario directories remain separate under the existing `Scenarios/...` paths.

The new generic mod `launchConfig` selects a relative data directory and passes it as a separate argument to the base executable. Configured content mods bypass bundled helper executables. Missing folders and paths escaping the mod installation are rejected. Live recipe changes and removals persist to installed metadata for offline use. Base arguments and player settings are not rewritten.

Tempus Irae uses the publisher's Redux 1.0 release, requiring Aleph One 1.10.1 or later; the current Marathon 2 recipe selects 1.11.1. Native Linux still requires an installed/located engine. The Marathon 2 Mac bundle was inspected: its maps precede external scenario files. Mac scenario launches therefore require the separately cached standalone Aleph One 1.11.1 engine; its complete DMG hash matches the GitHub release digest. Automated tests do not establish physical gameplay.

## Health checks

Transport failures remain inconclusive after bounded retries; genuine 404/410 responses remain broken. An inconclusive GitHub fallback cannot create an update patch. GET fallback response bodies are immediately cancelled, including servers ignoring Range, so probes do not consume complete multi-GB packages.

## Delivery

Production catalog application and launcher distribution must be verified separately. Source validation and passing tests are not claims that installed launchers already contain the new launch behavior.

- Release `97d9ecbe` deployed successfully; the guarded wave applied all nine records. Fresh public API readback matched every edited field.
- Live admin Re-check cleared all nine repaired entries. Only the excluded Ryzom outage remains in Version issues.
- Repository checks and macOS/Linux builds passed. Windows 0.3.253 passed all 19 Electron smoke tests after the ARMA test was made to wait for initial Home navigation before clicking Friends.
- The bundled catalog includes the repaired Genshin URL. Windows packaging/upload is tracked separately from these verification results; unsigned builds remain on the admin channel.
