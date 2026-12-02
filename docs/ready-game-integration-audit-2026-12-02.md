# Ready-game integration audit — December 2, 2026

Scope: the 17 records returned by the authenticated admin Ready filter, plus
Resident Evil's two active editions. All browser work used the built-in browser.
No publication/status changes, catalog seeding or credential retrieval.
BallisticNG and Unfortunate Spacemen dedicated hosting are explicitly deferred
by the user. The unsigned launcher integration release is 0.3.245; rollout
results are recorded below when confirmed.

## Applied through the CMS

- **LibreCorsa:** changed only its install recipe from a homepage handoff to
  official Windows x64, macOS ARM64/x64 and Linux x64 packages. Downloaded all
  four packages, matched upstream SHA-256 values and inspected their layouts.
  Native execution on each operating system is still untested. Unsigned macOS
  builds can require the operating system's normal approval process.
- **Resident Evil Containment:** changed only its install recipe to the author's
  ModDB v1.3 download, targeting `Resident Evil Containment.exe`. Downloaded the
  archive, matched the author's MD5 and inspected the executable paths. This
  was an archive check, not a gameplay/controller test.

The CMS confirmed both recipe-only saves. No other game fields were saved.

## Prepared locally, not yet live

- Party support accepts actual Steam store acquisition links and located copies
  for supported couch games. Bang Average Football gets four-player couch
  streaming; BallisticNG and Blastlane Racers preserve native online play as
  default and also offer couch streaming.
- Browser-only multiplayer now appears in the launcher party picker, opens
  its HTTPS game URL, and passes readiness without claiming a local install.
  Store links, desktop editions and selected mods still require installation.
- Native lobby instructions are sent with the party and rendered in both web
  and launcher party views. No address, port or dedicated process is fabricated
  for an official matchmaking service.
- Resident Evil parties require SHATTERED. The two-player complete campaign is
  distinguished from experimental three/four-player support. Original Resident
  Evil and Bio-Crisis are not offered as multiplayer editions.
- Controls documentation now covers keyboard, controller, wheel/pedals,
  flightstick and touch as distinct input schemes. Ready-game data contains
  researched bindings for nine games and explicit limitations/setup guidance
  for the remaining eight. Some of the nine binding lists are partial.
- The launcher no longer invents WASD/Space/A/X controls for an unknown game.
  Notes-only guidance is preserved and displayed in the in-game helper.
- The native controller registry preserves upstream input for supported games.
  This is not a keyboard/mouse emulation profile and does not imply that every
  physical USB device has been tested. No synthetic profile was promoted to
  verified, and no untested anti-cheat compatibility was claimed.
- `platform/scripts/catalog-wave.pending.json` targets exactly these 17 game
  records' `controls` fields (expected empty), plus Initial Unity's `features`
  field (expected the two existing features). It is a compare-and-set wave;
  it must not be regenerated from seed data or applied with local credentials.
  Exact current values, including Initial Unity's features-array order, were
  read from the authenticated admin API before finalizing the comparison.
- `platform/scripts/catalog-waves/ready-solarus-dx.draft.json` is a separate,
  inactive install proposal. It combines Solarus 2.1.4 with the 1.12.3 quest.
  The new launcher resolver supplies the absolute quest path and fails clearly
  if quest data is missing. Release that resolver before activating the recipe.

## Per-game disposition

- **Mystery of Solarus DX:** Windows/macOS/Linux runtime-and-quest recipe staged,
  not live. Keyboard defaults and new-save Solarus 2.1.4 pad bindings sourced
  from the engine; old saves can override them. Single-player; no hosting.
- **Unfortunate Spacemen:** existing Windows Steam install handoff and executable
  hints retained. Added native lobby instructions and documented keyboard
  controls. No verified gamepad profile. Dedicated tool 824240 needs a Windows
  runtime and a distinct Steam game-server login token per server. The user
  explicitly deferred dedicated hosting on December 2; it remains disabled.
- **IronWolf:** existing Windows Steam handoff retained for the free non-VR
  edition. Native co-op instructions added. The developer confirms full Xbox
  and PlayStation controller support; native input is preserved. Exact action
  bindings follow the game's prompts, not the VR motion-controller layout.
- **Resident Evil Containment:** Windows archive recipe saved live. Its input
  config uses numeric values without reliable action labels; an in-game check
  is required before documenting them. Single-player; no dedicated server.
- **Resident Evil:** GOG acquisition and Locate retained. Current GOG release
  supports modern pads. SHATTERED's GitHub launcher recipe and .NET 10
  prerequisite retained; users supply their own licensed base files. Bio-Crisis
  remains separate and single-player. Edition-specific bindings are unresolved;
  the launcher no longer presents base-game guidance as their controls.
- **CityRT:** existing Windows self-extracting portable archive and both Mac
  DMGs retained. Windows package layout inspected; Mac endpoints checked.
  Developer tutorial keyboard shortcuts documented. Online city service uses
  native join instructions; no dedicated binary or verified pad profile found.
- **BASEBALL 9:** Windows acquisition uses Google Play Games on PC; Android/iOS
  use official stores. No standalone native desktop package or verified pad
  profile. Mobile touch actions remain managed by the game.
- **Battle Drones:** official browser build retained. Keyboard, mouse and touch
  gestures documented from source. Existing invitation/seat-link party flow
  retained. No native gamepad map or dedicated binary established.
- **Bang Average Football:** Steam acquisition on Windows/macOS/Linux retained.
  Four-player shared-screen couch route added. Manual-based match/story pad
  actions documented; exact keyboard defaults remain unresolved. No dedicated
  server, because the multiplayer mode is local shared-screen play.
- **LibreCorsa:** four platform install packages saved live. Keyboard, gamepad,
  wheel calibration and touch guidance documented from developer docs. Native
  room-code multiplayer; do not confuse its web/signalling backend with a
  dedicated game simulation server.
- **BOMBANANA:** paid Steam acquisition on Windows/macOS retained. Three-player
  lobby flow and native Steam Input support recorded. Exact role-specific
  bindings still need confirmation. Preserve the game's voice restrictions.
- **Property Rush:** browser room service retained, with party invitation
  instructions. Pointer/touch UI; no verified desktop pad or hotkey map.
- **TUNG:** free Windows Steam acquisition retained. Single-player; keyboard
  defaults and pad compatibility need an actual input check. No dedicated server.
- **BallisticNG:** GOG acquisition/Locate retained for Windows/macOS/Linux.
  Native online route plus optional two-player couch streaming. Documented
  device assignment and menu shortcuts; race-action defaults remain unresolved.
  The user explicitly deferred dedicated hosting on December 2; no hosting
  recipe was enabled or advertised.
- **Bigboard:** browser collection retained. Room-code/QR party instructions
  remain; controls vary by selected board game and device. No universal pad map.
- **Initial Unity:** existing official Windows Reborn portable recipe retained.
  Recorded shipped XInput throttle/clutch/reset/aura, menu navigation, partial
  keyboard bindings and wheel setup from the official build's input assets.
  PlayStation/DirectInput pads require the existing virtual Xbox bridge. Other
  bindings and physical-wheel calibration remain untested. Native online
  matchmaking instructions retained; no documented dedicated package found.
- **Blastlane Racers:** Windows Steam acquisition retained. Current release's
  native online route is preserved, with optional four-player couch play.
  Native pad support/reset documented; the developer explicitly says there is
  no handbrake/drift button. Other default race actions still need confirmation.

## Evidence and rollout boundaries

Per-scheme sources are in `launcher/services/readyGameControls.json`; the same
payload is staged in the catalog wave. The controls schema validates it and
parity tests compare renderer vocabularies and the pending/offline copies.
No source-derived record is marked physically verified.

Automated checks cover launcher resolution, notes-only overlay rendering,
edition separation, controller configuration preservation, party modes, adapters,
catalog-wave validation and TypeScript. They do not establish that a downloaded
game launches successfully on another OS, accepts every controller, streams to a
guest, or runs a dedicated server. Those are remaining acceptance checks, not
completed work.
