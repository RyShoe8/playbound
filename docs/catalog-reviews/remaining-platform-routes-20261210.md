# Remaining platform routes — 2026-12-10

## December 12 package availability correction

Unknown Horizons is absent from the current Debian stable amd64 package index,
but present in oldstable, testing and unstable. The shipped route uses the user's
configured repositories, so the route's existence does not guarantee installation
on every Debian/Ubuntu release. Launcher 0.3.263 adds a local `apt-cache policy`
check before confirmation/elevation. It does not add repositories or mix releases.
Existing installed packages bypass that availability check. Source receipts:
`unknown-horizons-linux-package-20261212.json`. Native save activation is still
pending actual package/runtime validation.

## Release state

Released in launcher 0.3.258: public Linux and Mac channels and the unsigned
Windows/admin channel. The signed Windows public channel was not changed.
Website deployment and repository checks passed for e5d5ce26. The guarded wave
bcc96765 applied successfully and was cleared by 658c62b0.

Modern launchers request `installCapabilities=platform-routes-v1`. Both the
catalog and per-game install APIs filter the new routes and platform-scoped
add-ons for older clients. Query-string variants retain independent CDN caches.
Verified live responses for Warframe, Unknown Horizons and Wings of Dawn return
new Linux routes only to capable clients and no scoped add-ons to old clients.
Unreal Tournament remains draft; the guarded Action verified and updated it
without changing publication state.

Only four exact game records and their listed installer fields are changed.
Existing Windows recipes, publication state, descriptions and other platforms
are untouched. All four reviewed production catalog updates are applied.

## Linux installation routes

- **Warframe:** platform-scoped Steam route, including Flatpak Steam library
  discovery. Steam owns Proton and its prefix; PlayBound must not launch the PE
  executable through a new Wine prefix. This handoff preserves controls guidance,
  launch counts and launch telemetry. Process-lifetime/cloud-save tracking is
  not provided by this external-protocol handoff.
- **Unknown Horizons:** Debian/Ubuntu distribution package installation with
  a PlayBound confirmation and PolicyKit authorization. Confirm package state
  and executable before registering a managed wrapper. System packages remain
  installed when the PlayBound entry is removed. Other distributions need their
  software manager and Locate; do not describe this as universal Linux support.
- **Wings of Dawn:** official Knossos EX17 Linux engine plus nine required
  platform/architecture-scoped content archives. Content has official SHA256
  checksums; archive extraction occurs in staging before promotion. Unsupported
  ARM installations fail before downloading incomplete content. AppImage
  extraction mode avoids requiring FUSE. Engine extraction/capability query was
  exercised; the complete multi-GB game and graphical gameplay were not tested.
- **Unreal Tournament:** pinned OldUnreal Linux installer, SHA256 verification,
  explicit publisher terms acceptance, staging and actual executable selection.
  Register `System/ut-bin`, the installer's architecture-selected symlink, not
  the first executable from another architecture. Cancellation kills installer
  descendants before cleanup. A real unprivileged VPS install completed all 81
  compressed maps and produced the native AMD64 game executable.

## macOS findings before the follow-up below

Unknown Horizons' official macOS instructions are an old source-build workflow,
not a verified current binary installer. Preserve the platform declaration;
do not substitute a source ZIP or remove the platform to hide this gap.

OldUnreal's macOS installer is only the asset setup phase. The actual game app
is distributed separately in UnrealTournamentPatches. Inspected the published
UT99Installer archive and its Installer.command: it downloads a checksum-verified
ISO, installs assets under ~/Library/Application Support/Unreal Tournament and
decompresses maps with its bundled UCC. It then explicitly asks users to install
the separate game patch. Registering UT99Installer.app as the game is incorrect.
The first Linux wave therefore did not mark either Mac route configured.
The follow-up below implements and natively verifies the two-stage Unreal
Tournament workflow; Unknown Horizons remains limited by upstream availability.

Sources:
- https://github.com/OldUnreal/FullGameInstallers/releases/tag/macos-installers-1
- https://github.com/OldUnreal/FullGameInstallers/tree/master/Linux
- https://github.com/unknown-horizons/unknown-horizons/wiki/MacOS
- https://api.fsnebula.org/api/1/mod/json/wod/2.1.0
- https://api.fsnebula.org/api/1/mod/json/fso-wod/17.0.0

## ANEURISM staging

Only PlayBound VPS 147.93.133.235 was used. Nucleas was untouched.
The live helper was not replaced. Customer hosting remains rejected by the
existing recipe/readiness gates.

New staged helper implements per-room Unix identities, private home/world
mounts, immutable engine mounts, private PID/network namespaces, empty
supplementary groups, no capabilities, no-new-privileges, disabled nested user
namespaces, per-identity/slot/token locks, and bounded cgroup resources.
Each customer must use its own private Steam credentials, with no global-token
fallback. Account creation occurs only after credential/occupancy validation.

Bubblewrap canonicalizes directory descriptor paths. A UID-specific traverse-only
ACL on the shared parent and that room's directory permits mount setup without
granting directory listing, parent writes, or access to another customer's room.
The `acl` package is now an installation dependency. Installing it on the VPS
triggered Ubuntu needrestart's game-host agent restart; the agent recovered and
the existing community supervisor PID 474646 and namespace pb-aniv-27700 remained
running. The disposable probe namespace was removed after each test.

The real kernel probe passed writable own data, hidden host files, read-only
engine, empty groups, zero effective capabilities, no-new-privileges, and
enforced CPU/RAM/no-swap/256-task limits. A second probe passed with an explicit
1.5-core/768-MiB allocation. Customer starts require bounded explicit allocation
values from the control plane; there is no fixed customer resource fallback.
The probe is not authenticated
gameplay or management acceptance. Still required before promotion:

- A separate GSLT for native authenticated startup while the community token
  remains in use (requested from the operator by private file path).
- Actual game state persistence and restart/adoption checks.
- Agent management/backup/restore access to files created by the private UID.
- Customer credential UI/readiness integration and deployment/version gating.

## Validation

- Full launcher suite: 1,351 passed, 2 platform-specific skips, 0 failures.
- Native setup Linux tests on VPS: 5 passed, including real child cancellation.
- Installer platform and launch-fixes schema tests: 49 passed.
- ANEURISM helper tests on VPS: 13 passed; agent control tests: 2 passed.
- Disposable ANEURISM kernel boundary acceptance: passed.
- Platform TypeScript check: passed.
- Targeted launcher lint and syntax checks: passed.
- Offline and production guarded wave validation: passed.
- Launcher build smoke tests: all 19 passed. Windows unsigned upload, public
  Mac/Linux builds/promotions, and both release repository check runs passed.

These results do not claim physical controller/gameplay testing, a macOS
installation, or completion of customer hosting rollout.

## macOS completion follow-up — 2026-12-10

Unreal Tournament now has a reusable two-stage native installer capability,
`macUnrealAssets`, selected entirely by catalog data. It installs the native
OldUnreal app and checksum-pinned original CD assets, prepares all 83 maps,
and registers the playable wrapper instead of the publisher setup application.
No game files are hosted by PlayBound. Existing managed settings/content are
preserved; the user's separate Application Support installation is untouched.

Native acceptance passed on Intel and Apple Silicon in GitHub run 48705070749:
the engine loaded DM-Deck16][ and reported Game engine initialized. The checks
include installation paths containing spaces. This is automated engine/asset
validation, not a human gameplay test. Local tests cover checksums, cancellation,
missing decompression output, preservation and symlink refusal.

The guarded catalog payload is unreal-tournament-macos-20261210.json. Activate
it only after the platform-routes-v2 API and matching launcher are deployed.
It changes only the Mac URL/filename and guarded fixes; Linux is preserved.

Unknown Horizons cannot yet be marked complete for modern macOS. Its official
https://unknown-horizons.org/downloads/ explicitly says there is no Mac build
for the current legacy release; the last compiled Mac version is 2014.1.
https://unknown-horizons.org/support/ says the FIFE version is no longer supported,
and the replacement Godot version is not playable. No maintained current Mac
installer was verified. Supplying a source archive or the 2014 app as a current
one-click installer would be incorrect. Its catalog/platforms were not changed.
