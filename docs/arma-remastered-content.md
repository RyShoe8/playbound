# ARMA Remastered: approved content and hosting

This work covers only `arma-cold-war-assault-remastered` and the six approved
additions. Dried Blood and CWR Community Edition are not included.

## Content and ownership

- `fdfmod`: FDFMOD 1.35, FDFMod Team; Remastered package curated by Gorasu.
  Edition ID `6b0f36fe9a4e28edc244a087`, folder `finmod`, advertised ID `fdf-mod-1.3`.
- `csla-ii`: ČSLA II 2.2, ČSLA Studio and original contributors.
  Edition ID `6b0f37616b1621070807267a`, folder `@CSLA`, advertised ID `csla-2.2`.
- `arma-cwr-mfcti`: MFCTI 1.16, Mike Melvin; folder `@MFCTI`, advertised ID `mfcti-1.16`.
- `arma-cwr-ww4`: Sanctuary's WW4 Modpack 2.5 + patch 1 + the September 24,
  2026 Remastered compatibility patch. This is not WW4 Extended.
  Folder `@ww4mod25`, advertised ID `playbound-ww4-2.5-cwr`.
- `arma-cwr-ffur`: FFUR 85 (2008), Thunderbird84 and the FFUR team, with
  Solus's SLX contributions credited. Folder `@ffsx85`, advertised ID `ffur-85-2008`.
- `arma-cwr-amazing-animation`: A.R. Archive's compilation, 1.24 + 1.25p2,
  packaged with its WW4 preset, 16:9 configuration and cheat console disabled.
  Folder `@AmazingAnimation`, advertised ID `playbound-aa-1.25p2-ww4`.
  The individual contributors retain their credits. This is always opt-in.

FDF and ČSLA are nonstandalone editions; the others are mods. Original readmes
and credits remain in their archives. No bundled installer/helper is executed.
No retail game assets are included in the public mod downloads.

The engine and retail assets come from the owner's GOG installation. Locate
the `Remastered` directory, not `ColdWarAssault.exe`. Windows uses
`PoseidonGame.exe` / `PoseidonServer.exe`; Linux uses `PoseidonGame` /
`PoseidonServer`. These packages do not support macOS natively. Classic OFP/CWA
uses a different network protocol and cannot join these Remastered sessions.

## Install and party behavior

The two edition installers copy an owned Remastered installation into a new
edition directory, omit unrelated installed mods, verify the overlay, then
atomically replace the destination. Failed extraction preserves the existing
edition and the retail source. The four mod archives contain `mods/<folder>`
and install relative to the detected Remastered root.
Base-game mod installs, launch readiness and self-hosting resolve the requested
edition explicitly. Selecting FDF as the last-used edition cannot redirect an
MFCTI install into FDF's directory or substitute it for a missing ČSLA install.

The party leader explicitly chooses the base game, an edition, or a mod.
Changing that selection releases the previous hosted room/LAN, increments the
local-server revision, clears connection state and requires everyone to ready
again. Installed optional mods never become party requirements automatically.
Unknown or conflicting mod combinations are rejected. FFUR + MFCTI is the
only reviewed multi-pack combination, although the simple picker lists single
packs. Public-server joins preserve the server's advertised content ID.
Choosing a public server also replaces the party's required edition/mods and
clears readiness. Unsupported public-server content is rejected before the
party is changed. This avoids joining an MFCTI server with an old FDF selection.

The shared Server panel and Ctrl+P helper expose player slots, starting mission,
mission difficulty, join password, in-game voice, vote percentage and the
minimum player count for mission voting. These use native config and require
a restart. Mission AI is not a generic bot-fill quota. Native chat admin
commands are not exposed as an invented RCON interface. UDP discovery reports
human players; AI count remains unknown. Two engine transport-reserved slots
are subtracted from the advertised maximum.

## Verification on December 1, 2026

- Six hosted ZIP URLs responded successfully and matched their published
  sizes; the publishing job verified full checksums. Reproducible package
  inputs and path/collision validation are in `platform/scripts/cwr-mod-packages.mjs`
  and `assemble-cwr-mod-packages.mjs`.
- The Windows integration check used the actual edition installation service,
  archive extraction, local-server controller and UDP readiness probe. Base
  ARMA and all six packs each reported 0/12, stopped, restarted and reported
  0/8, with the expected content ID. All 14 cases passed.
- The Linux VPS staging check used the new production recipe and native
  engine 3.05, bound only to loopback. The same 14 cases passed and stopped.
- The real managed-agent staging check passed for the base game and all six
  packs. Each retained the same PID and room identity across an agent restart,
  answered player queries after recovery, changed from 12 to 8 slots on restart,
  and stopped without leaving a process or listener. Results are retained in
  `D:/Playbound/.release-worktrees/arma-audit/managed-results-20261201.json`.
- FFUR + MFCTI passed the same managed recovery, query, slot-change and stop
  checks, advertising `ffur-85-2008;mfcti-1.16` as expected. This remains the
  only allowed multi-pack combination.
- Results are retained under `D:/Playbound/.release-worktrees/arma-audit/launcher-runtime-lcyG3o/results.json`
  and `/opt/playbound-host/staging/arma-cwr-20261201/recipe-6wJgp6/results.json`.
  These are operational evidence, not catalog play-test certification.
- A real human client match was not performed. No content was marked
  play-tested or promoted based on these checks.
- The complete platform suite passed 2,314 tests. Two temporary MongoDB suites
  initially hit C: drive's free-space threshold; all 38 affected tests passed
  when rerun with private temporary storage on D:. No production database was
  used. Launcher unit tests: 704 passed before the password regression check. Agent suite: 401 passed, 49 skipped by
  the Windows test run. Package path/overlap validation passed.
- TypeScript, changed-file lint, and the production build passed (855 static
  pages). Electron smoke checks exercised signed-in/signed-out navigation plus
  ARMA's content picker and missing-mod installation. Changing a pack retains
  focus and viewport position; the selector also fits a 500-pixel viewport.
  The Electron check also calls the real mod-target resolver with FDF selected
  as the last-used edition and verifies that MFCTI still targets the base game.
- Each mod's CMS install instructions now contains four explicit steps,
  including matching the party selection. Amazing Animation remains opt-in.
- Customer hosting passed the same lifecycle checks for all eight selections
  (base, six packs and FFUR + MFCTI) using individual Unix identities. Every
  server stayed inside a one-core, 1 GiB RAM cgroup with swap disabled. The
  complete per-selection evidence is in `docs/acceptance/arma-remastered-20261201.json`.
- The actual Linux boundary denied reads of 18 other customer data homes,
  writes to the pinned engine, unallocated UDP binds, TCP `bind(0)` and UDP
  traffic to another local port. The engine sees only its private writable
  data and the read-only, checksum-verified 9,543-file engine/content bundle.
- FDF exposed two real startup requirements. Remastered creates an internal
  UDP peer using `bind(0)` and connects to its own allocated port. Both are now
  explicitly scoped to this profile; other listeners/local services remain
  blocked. FDF also needs a 4 GiB virtual-address allowance for mapped assets
  and network-thread stacks. This is separate from the enforced 1 GiB RAM cap;
  it is not a capacity measurement or an occupied-server sizing guarantee.
- The additional Linux helper checks passed: 63 runtime, 7 bind-policy,
  4 ARMA configuration, 2 fresh-enrollment and 26 asset-boundary tests. The
  typed ARMA identity and readiness tests passed on Linux as well.

## Production release and remaining publication limits

The six curated catalog entries and hosted packages exist. FDF/ČSLA remain
hidden; the four mods remain Testing. The corrected `requiresBaseDir` recipe
field is saved for both editions. The four-record, checksum-only catalog wave
completed successfully in GitHub Actions run `46769624936`. It required the
prior hash to be empty and changed no editorial, publication, game or unrelated
fields. The applied wave was cleared by the workflow's own commit.

The website integration was deployed from `44261cde` through the authorized
main-branch release. The licensed engine and approved content were installed
privately under `/opt/playbound-host/games/arma-cold-war-assault-remastered`.
The live agent and root helpers are deployed. Both agent restarts retained all
five existing managed servers with their original PIDs; no party rooms were
active. UDP ports 1985–2005 have the matching firewall rule.

Production checks passed for a base community server and an isolated FDFMOD
customer server. Both returned 0/8 and the correct content ID from the live
agent and from a separate machine across the public Internet. Both temporary
servers were stopped afterward. Password-protected startup also passed: engine
3.05 requires the password in `--password` as well as the configuration so its
internal peer can authenticate. This correction is included in hosted and
launcher self-hosted servers. These checks do not certify a human client match.

Unsigned launcher 0.3.243 was uploaded to the admin Blob channel. Version
0.3.244 supersedes it with the password correction and the macOS smoke-fixture
fix. The cross-platform party UI is tested on macOS, but the owned Remastered
engine remains Windows/Linux only. Public signed launcher users remain on the
existing release; the hidden editions and Testing mods have not been promoted.
Avoid publishing their install options before matching launcher support reaches
the intended users.

Paid customer hosting's separate Unix identity/resource profile and pinned
9,543-file licensed bundle are installed and verified on the live VPS. Selecting
ARMA profiles in a hosting tier is a separate catalog/configuration change;
existing subscriptions, tier games and unrelated catalog rows were not changed.

The root-only publisher is `platform/game-host/tools/install-cwr-customer-assets.py`.
Run it from a root-owned checkout containing `customerArmaCwrAssets.json` after
the licensed engine and approved packs are installed at the fixed source path
above. It validates every file and atomically publishes
`/usr/local/libexec/playbound-isolated-cwr-data-305`; it refuses replacement of
an existing destination. `install-customer-runtime.sh` installs the typed
bootstrap and fresh-enrollment helper. The matching resource helper must also
be deployed. No caller can choose a binary, path, UID or arbitrary argument.

Automatic engine updates are explicitly manual: update the owned GOG/Steam
engine and assets together, review new pins, then validate protocol and content
compatibility in staging. Do not configure an anonymous downloader for the
licensed retail package. Arbitrary Workshop/executable uploads and world-data
backups are not offered. Config restore points use the existing typed settings
path; mission-defined saving does not establish a generic world-backup format.

Temporary staging sudo access is removed; test identities remain reserved
permanently. Python entrypoints now explicitly use LF in Windows checkouts so
copying them to Linux cannot corrupt their interpreter arguments. Deployment
backups and verification records are retained in the root-only
`/usr/local/libexec/playbound-cwr-staging-20261201` audit directory.
