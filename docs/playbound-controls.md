# PlayBound Controls (Windows V1)

PlayBound Controls maps a physical controller to keyboard and mouse input for a game or edition with a verified Control Profile. The user presses Play; the launcher fetches the profile, activates the Input Engine, and releases its synthetic keys and mouse buttons when the game exits or fails to launch.

## Authoring and rollout

### Input choice for catalog games

The launch chooser applies to testing, ready and published games using their
documented `controls.schemes` and explicit native-support flags. A supported
controller, flightstick, wheel or touch scheme offers that input method without
a per-game launcher registry entry. Publication status does not activate or
disable the chooser. Library, edition and deep-link launch cards obtain missing
control data through the authenticated game-detail IPC path; offline launches
retain the metadata and bundled control documentation available locally.

An explicit edition controller override wins over the parent game. Documented
unsupported schemes are not offered, and absent control data is not treated as
support. Phone and mixed-controller choices require gamepad support. Wheel,
touch and flightstick choices use native game input without activating the
gamepad mapper or rewriting gamepad configuration. These choices do not create
new bindings or certify physical device behavior. Games still need accurate
control-method data in the catalog.

Regression coverage includes all four secondary schemes in all three statuses,
unknown/offline behavior, edition overrides, native configuration guards and
three Electron tests using the real preload/IPC bridge.

December 12 laptop validation: 1,382 launcher tests passed with two
platform-specific skips; all three Electron chooser tests and three catalog
propagation tests passed. Platform TypeScript checking and changed-file ESLint
passed. Deployment of the platform change and distribution of the matching
launcher are still required; this validation did not alter live catalog data.

Open **Admin → Games → Control Profiles**. Create a draft recipe for an existing game slug and, if needed, an existing edition slug. The editor starts with left-stick WASD bindings. Add semantic actions (`id`, `label`, keyboard or mouse-button `output`) and bind physical inputs to those actions. The supported inputs are the standard pad buttons, `LEFT_UP`, `LEFT_DOWN`, `LEFT_LEFT`, `LEFT_RIGHT`, `LT`, and `RT`. The right stick controls mouse motion using `stickMouseSettings`.

Test the draft with a physical controller on Windows before setting `status` to `verified`. Record the tested controller and mark anti-cheat compatibility verified only after checking that game's behavior. The API rejects verification without those checks. Exactly one verified profile is allowed per game and edition. An edition uses its own verified profile when present, otherwise the game's base profile. Draft and testing profiles never activate for players.

**OutRun pilot:** `launcher/services/inputEngine/profiles/outrun.json` is a testing recipe for the locally installed OutRun 4.0 Windows build. Its steering, pedals, and gear outputs come directly from `Resources/Settings/Settings.txt`; Start confirms with Enter, B goes back with Escape, and D-pad Up/Down navigates menus. D-pad Left/Right and the left stick both steer so players can choose digital or analog input. A is unbound rather than duplicating Start. The right stick does not move the mouse. `node launcher/services/inputEngine/outrun.test.js` verifies the command stream and key releases. There is no build-specific override: signed and unsigned launchers read the same live catalog profile, so what you test unsigned is what ships signed. A `testing` profile appears as **PlayBound Controls Preview** in the input-choice popup; a `verified` one appears as **PlayBound Controls**. Record the physical controller and verify the profile only after the drive and menu behavior are observed. Version 5.0 is the public install recipe, so confirm its shipped key settings too before making this profile public.

The public controls page distinguishes native support from PlayBound Enhanced. The launch input-choice popup also recognizes an available PlayBound Controls profile even when the game reports no native controller support. Its controller choice activates keyboard/mouse synthesis directly, without Gamepad Bridge or a virtual controller. The launcher activates PlayBound Controls only for a verified keyboard/mouse profile on Windows and skips it when keyboard input or phone/couch mode is selected. The .NET input host is required in Windows builds; the older PowerShell fallback supports virtual pads but cannot synthesize keyboard or mouse input.

## Shared in-game overlay

The existing PlayBound overlay has **Server** and **Controls** tabs. Open it with `Ctrl+P` on Windows or `⌘+P` on Mac. Controls works without a party; Server continues to manage party servers. During a Windows PlayBound Controls session the Controls tab shows the active profile and button bindings. Look sensitivity and invert-Y take effect immediately and are saved locally per profile target. The Controls engine itself is Windows-only in V1, while the shared overlay and its Mac shortcut remain available for server management.

## Input path

The launcher renderer reads the physical pad through Chromium's Gamepad API and forwards frames over IPC. The main-process Input Engine turns button edges, left-stick directions, and trigger thresholds into game actions; the response curve turns right-stick movement into mouse deltas. The existing .NET controller sidecar sends keyboard and mouse events through Windows `SendInput`. It accumulates fractional mouse movement so low sensitivity still produces motion. No SDL3 dependency or new kernel driver is required for this version.

The launcher tests cover action edges, context changes, directional/trigger inputs, response curves, release commands, and solo/party overlay rendering. Before verifying an actual game profile, test normal exit and a forced game kill with a real pad, then confirm all held inputs release and the mouse response feels appropriate in that game. Games that read only raw device input may require a future game-specific backend.
# December 12 research follow-up

The original 70 starter storefront entries have a per-entry research outcome in
`controller-research-audit-20261212.json`: 53 documented keyboard/mouse previews,
five publisher-declared native controller routes, and 12 unresolved starters.
The previous pass added twelve documented previews using original PC instructions,
in-game captures, publisher patch notes, and attributed game-data extractions.
Documented previews may cover a basic pointer route or a subset of actions;
the recipe notes identify those limits. They are not hardware acceptance.
These are storefront slots, including games appearing in multiple stores.
The pack still selects 100 games per store (Steam, Epic and EA); EA popularity is
a Steam concurrency proxy, as recorded in the target snapshot.

Research is not gameplay acceptance. The 12 unresolved entries are not finished
game-specific profiles. Their notes identify the missing evidence, incompatible
platform evidence, or unavailable manual. They remain testing previews with no
tested-controller claims. The documented previews also require gameplay testing.
No input files or existing player bindings are overwritten.

Age of Empires II uses the documented Definitive grid preset. Shop Titans and
Firestone use published PC hotkeys. Dressmaker maps the developer-documented
mannequin camera interactions while retaining its limited-preview scope.
Chuzzle uses a pointer-only drag layout. Unresolved mouse-driven casual games
omit unrelated keyboard shortcut layers, and Escape from Tarkov now receives a
shooter starter instead of a strategy cursor layout.

Validation: 1,444 launcher tests passed, two skipped; 13 focused controller tests
passed after the final research-note and starter-layout changes. No physical
controller/gameplay acceptance or signed launcher release is claimed.

The subsequent Galactic Adventures pass inspected the original EA manual scans,
pages 8-10, and replaced the generic strategy layout with captain movement,
right-button camera rotation, stance, stealth, sprint, targeting and abilities.
The archive identifier spells Galactic as `galatic`; the earlier lookup missed it.
This profile follows the 0.3.261 release cut and requires a later launcher build.

Zuma's Revenge now uses a documented PC pointer preview from Marc Saltzman's
firsthand Gamezebo review: aiming, firing/selecting and right-click ball swapping.
The overlay names these game actions; undocumented wheel and keyboard actions
remain omitted. This also follows the 0.3.261 release cut.

Europa Universalis IV now uses the original Paradox PC manual for a limited
selection, army-movement, pause and zoom preview. Screen-edge panning and other
interface controls use the pointer. Generic shortcuts are removed; later-patch
and custom bindings still require checking in the installed game.

Escape from Tarkov now has a limited, historically documented combat preview
using GameSpot's 2021 firsthand settings transcription. It corrects interact and
crouch, maps prone, lean and the raid timer, and removes generic shortcut keys.
The overlay explicitly requires checking current bindings and press types;
advanced weapon handling remains on keyboard/mouse. Online compatibility and
physical controller gameplay remain unverified.

VALORANT now uses an authored PC keyboard baseline for abilities, walk, interact,
weapons and Spike controls. Agent-specific overrides and hold/toggle preferences
remain unchanged and must match the selected preview. This is not a console
controller mapping or a claim of Vanguard compatibility.
