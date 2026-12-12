# Game reliability: remaining save gaps

## December 12 follow-up

OpenHV Linux now has an applied standard-folder recipe in
`platform/scripts/catalog-waves/openhv-linux-saves-20261212.json`. The current
public/admin Linux 0.3.262 AppImage was downloaded and verified against its feed
SHA-512. Its packaged save modules passed root-selection and four synthetic
backup/restore/undo cases. The profile follows modern XDG-over-legacy precedence
and filters to `.orasav` files. Custom engine/portable roots remain excluded.
See `catalog-reviews/openhv-linux-saves-20261212.json` for receipts and rollout status.

The December 7/8 inventory below is historical. TripleA Windows is now live,
and Stardew Linux already has a native-runtime-gated XDG profile. Unknown Horizons
now has a Debian Linux install route, but its live saves remain Windows-only;
Linux save activation still needs package/runtime validation. Do not reuse the
old missing-route or missing-client-capability explanations as current blockers.
The current Debian stable index has no Unknown Horizons package; oldstable,
testing and unstable do. The distribution route is implemented but availability
depends on configured repositories. See the December 12 package review.


Audit date: 2026-12-07. Observed live data: 2026-12-08T00:41:03.787Z.

## Post-rollout status — workflow 47959676227

[The apply workflow](https://github.com/RyShoe8/playbound/actions/runs/47959676227) succeeded for 14 records (13 games plus the OpenPrivateer opt-out), and integration verification freshly matched all 14 public results. Code commit: 3a5e0a5e; pending was cleared by bot commit 02867ffc. The offline catalog has since been regenerated from live. No launcher release bump occurred.

Current base counts: catalog-configured=69; needs-research=63; provider-managed-progress=27; no-local-save-rule=23; legacy-configured=4; outside-launcher-sync=9; withdrawn-root-resolution=1. Explicit edition opt-outs: 13. Catalog-configured increased from 66 to 69 (TripleA, Privateer Gemini Gold and Hurrican); needs-research decreased from 65 to 63; prepared-needs-launcher decreased from one to zero. These are base classifications: TripleA Windows and Hurrican Windows remain outside the applied platform scopes. Full-catalog cloud coverage and gameplay acceptance remain incomplete.

The earlier audit counts, drift/platform-gap lists and Wave A preparation notes below are historical snapshots, not current rollout blockers for applied profiles. Windows TripleA, new XDG_CONFIG_HOME-dependent Stardew Linux, OpenHV Linux root semantics, native Unknown Horizons route verification and unverified account-sensitive targets remain unresolved as documented.

## Scope and evidence (pre-rollout audit)

Read AGENTS.md. Compared the 196-game bundled catalog, all 196 live catalog games, public edition endpoints (155 active and one archived), inventory, candidates, and implemented saveLocations.js. No missing or removed base slugs. Existing inventory had 85 edition entries; added 71 returned editions and retained the archived entry explicitly. This audit changed documentation only: no DB write, recipe activation, code edit, commit, or gameplay test. Prior synthetic-test claims in candidate records are historical evidence, not rerun results.

Sources: [live launcher catalog](https://playbound.club/api/launcher/catalog); per-game /api/games/{slug}/editions endpoints, recorded in inventory; local launcher/catalog.js, launcher/services/saveLocations.js and cloud-save-candidates.json. Bundled catalog header is dated 2026-12-04.

## Corrected stale records

- Six prepared candidates exactly match live recipes and now say catalog-configured: necesse, openhv, widelands, vintage-story, rimworld, terraria. No activation was performed.
- RVGL original has no explicit edition save override; changed its candidate to inherited-recipe-unverified.
- Explicit saves=false is now identified consistently for 12 editions. It disables parent/legacy fallback; it does not mean the game has no progress.
- mrboom/standalone is archived.
- TripleA and Linux openSEEK need compatible client distribution verification, not implementation of selectors already present in this checkout.
- Removed contradictory Final Fantasy XI research wording that still called its base classification pending.

## Coverage boundaries

Pre-rollout base statuses: catalog-configured=66; needs-research=65; provider-managed-progress=27; no-local-save-rule=23; legacy-configured=4; outside-launcher-sync=9; withdrawn-root-resolution=1; prepared-needs-launcher=1. Counts are administrative classifications, not successful restore rates. No-local-save-rule includes research exclusions (AssaultCube, Teeworlds, Ye Guild Clerk) outside the runtime NO_LOCAL_SAVES map; preserved their supported research conclusions.

15 base save objects differ between bundled and live catalogs (including documentation text differences). Parent should refresh through the normal catalog workflow and check semantic compatibility rather than copy this report into the DB:

- cry-of-fear
- heroes-of-might-and-magic-3-complete
- mega-man-unlimited
- meteorite
- opents
- star-wars-jedi-knight-ii
- stronghold-crusader-hd
- the-dark-mod
- morrowind
- the-legend-of-zelda-xd2-mercuris-chess
- the-legend-of-zelda-book-of-mudora
- trigger-rally
- unturned
- ysoccer
- openseek

Configured base games with advertised desktop platforms lacking an applicable save rule (21): adding a win32 recipe must not imply macOS/Linux backup. These are advertised platform gaps, not proof that a native installer is offered:

- barotrauma: darwin, linux
- c-dogs-sdl: darwin, linux
- factorio: darwin, linux
- meteorite: darwin, linux
- necesse: darwin, linux
- openhv: darwin, linux
- re-volt-rvgl: darwin, linux
- rimworld: darwin, linux
- seven-kingdoms-ancient-adversaries: linux
- sonic-robo-blast-2-kart: darwin, linux
- stardew-valley: darwin, linux
- supertuxkart: darwin, linux
- terraria: darwin, linux
- the-dark-mod: darwin, linux
- morrowind: linux
- unknown-horizons: darwin, linux
- unturned: darwin, linux
- vintage-story: darwin, linux
- widelands: darwin, linux
- ysoccer: linux, darwin
- openseek: linux

Legacy-only base entries need root, filtering and restore review before treating them as current catalog recipes: baseball-stars-2, luanti, battle-for-wesnoth, warzone-2100. Catalog fixes.saves takes precedence; a missing platform on an explicit recipe does not fall back to LOCATIONS.

## Actionable blockers

1. TripleA: keep prepared recipe inactive until the distributed launcher is verified to support preferExisting/defaultRoot and the reviewed catalog rollout occurs. Confirm literal HOME/Documents/triplea preference and compatible maps/version on restore.
2. openSEEK Linux: same distribution/rollout gate for XDG_DATA_HOME with HOME/.local/share fallback; Windows/macOS are already configured.
3. Lost Alpha: remain withdrawn. Resolve the actual installed game root (fsgame.ltx) from the launched executable and inspect the shipped DC 1.4007 layout. Installer bins are not a save root. Ancestor selector support alone does not prove that layout.
4. Edition opt-outs and inherited recipes: inspect each edition executable, engine version and writable save root, then prepare an edition-specific override only when supported. Prioritize engine/conversion changes: Morrowind classic/TES3MP, Deus Ex GMDX/HX, Freedoom engines, Stronghold mods, Thief conversions. An edition label is not save-format evidence.
5. Vintage Story: inactive proposedRefinement narrows the active whole-Saves filter to *.vcdbs, *.vcdbs-wal and *.vcdbs-shm. The [official project wiki](https://wiki.vintagestory.at/VintagestoryData_folder) confirms those files under APPDATA/VintagestoryData/Saves. Require closed-world snapshots and restore checks; copying a running SQLite database is not established safe by this source. Minimap data is separately stored and remains excluded. Do not deploy the proposal from this audit.
6. Starbound: the [publisher recovery guide](https://playstarbound.com/broken-saves/) documents Steam storage/player files and backups. Catalog routes to GOG win64/starbound.exe. Confirm the GOG game root, storage overrides and universe files before proposing full-progress coverage; no activation-ready recipe added.
7. All configured profiles still need actual in-game save/load acceptance with matching content, existing installs, edition overrides and offline starts. This audit performed none. Verify settings preservation and withdrawn-recipe/cache behavior in the parent reliability work.

## Explicit edition opt-outs

- deus-ex-goty-edition/gmdx
- deus-ex-goty-edition/playbound-hx-coop
- heroes-of-might-and-magic-3-complete/playbound-hd-multiplayer
- heroes-of-might-and-magic-3-complete/hota
- stalker-anomaly/gamma
- soldier-of-fortune-platinum-edition/openmerc
- star-wars-jedi-knight-ii/jk2mv
- stronghold-crusader-hd/ucp3-playbound
- stronghold-crusader-hd/stronghold-europe
- morrowind/tes3mp
- thief-2-the-metal-age/t2x-shadows-of-the-metal-age
- thief-gold/the-black-parade

## Inherited edition recipes needing verification

- deus-ex-goty-edition/official
- dune-legacy/playbound-edition
- dune-legacy/dunecity
- dune-legacy/official
- freedoom/gzdoom
- freedoom/ashes-2063-standalone
- freedoom/zandronum
- freedoom/dsda-doom
- freedoom/ashes-2063
- freedoom/pirate-doom
- freedoom/official
- ground-control-anthology/playbound-connect
- ground-control-anthology/official
- heroes-of-might-and-magic-3-complete/wog
- heroes-of-might-and-magic-3-complete/official
- holocure/playbound
- holocure/official
- marathon-2/marathon-1
- marathon-2/marathon-infinity
- marathon-2/official
- medal-of-honor-allied-assault/official
- openra/combined-arms
- openra/crystallized-nexus
- openra/tiberian-dawn-hd
- openra/ra2
- openra/official
- openttd/jgrpp
- openttd/official
- quake-ii-enhanced/official
- re-volt-rvgl/rvgl-original
- re-volt-rvgl/rvgl-online
- re-volt-rvgl/official
- rimworld/rimworld-together
- rimworld/official
- rollercoaster-tycoon/official
- stalker-anomaly/official
- star-wars-knights-of-the-old-republic-ii-the-sith-lords/official
- star-wars-knights-of-the-old-republic-ii-the-sith-lords/tslrcm
- star-wars-knights-of-the-old-republic-ii-the-sith-lords/m4-78-enhancement-project
- star-wars-knights-of-the-old-republic/official
- star-wars-knights-of-the-old-republic/brotherhood-of-shadow
- star-wars-knights-of-the-old-republic/k1-community-patch
- shattered-pixel-dungeon/rat-king-adventure
- shattered-pixel-dungeon/rkpd2
- shattered-pixel-dungeon/official
- soldier-of-fortune-platinum-edition/official
- star-wars-jedi-knight-ii/official
- stronghold-crusader-hd/official
- daggerfall/daggerfall-online
- daggerfall/daggerfall-unity
- daggerfall/official
- morrowind/rebirth
- morrowind/classic-goty
- morrowind/official
- morrowind/tamriel-rebuilt
- tes-arena/opentesarena
- tes-arena/official
- the-ur-quan-masters/uqm-playbound-edition
- the-ur-quan-masters/uqm-hd
- the-ur-quan-masters/uqm-classic
- the-ur-quan-masters/official
- thief-2-the-metal-age/official
- thief-gold/official
- ysoccer/ysoccer-tournament
- ysoccer/official

## Editions without established coverage

- alien-swarm/alien-swarm-reactive-drop (inherits-parent-or-needs-research)
- alien-swarm/official (inherits-parent-or-needs-research)
- alien-swarm/lambda-wars (inherits-parent-or-needs-research)
- brawlhalla/brawlhalla-steam (inherits-parent-or-needs-research)
- brawlhalla/brawlhalla-competitive (inherits-parent-or-needs-research)
- diablo-hellfire/official (inherits-parent-or-needs-research)
- dota-2/dota-2-workshop (inherits-parent-or-needs-research)
- dota-2/official (inherits-parent-or-needs-research)
- dragons-dogma-online/legacyddon (inherits-parent-or-needs-research)
- dragons-dogma-online/official (inherits-parent-or-needs-research)
- dragons-dogma-online/dogma-rising (inherits-parent-or-needs-research)
- dungeon-keeper-gold/classic-dos (inherits-parent-or-needs-research)
- dungeon-keeper-gold/official (inherits-parent-or-needs-research)
- everquest/project-quarm (inherits-parent-or-needs-research)
- everquest/project-99 (inherits-parent-or-needs-research)
- everquest/official (inherits-parent-or-needs-research)
- f-e-a-r-platinum/fear-evo-combat-evolved (inherits-parent-or-needs-research)
- f-e-a-r-platinum/official (inherits-parent-or-needs-research)
- gamebuddies-io/browser (inherits-parent-or-needs-research)
- ground-control-2-operation-exodus/playbound-essentials (inherits-parent-or-needs-research)
- ground-control-2-operation-exodus/official (inherits-parent-or-needs-research)
- luanti/voxelibre (inherits-parent-or-needs-research)
- luanti/mineclonia (inherits-parent-or-needs-research)
- luanti/nodecore (inherits-parent-or-needs-research)
- luanti/exile (inherits-parent-or-needs-research)
- luanti/asuna (inherits-parent-or-needs-research)
- luanti/official (inherits-parent-or-needs-research)
- mrboom/retroarch (inherits-parent-or-needs-research)
- mrboom/official (inherits-parent-or-needs-research)
- old-school-runescape/runelite (inherits-parent-or-needs-research)
- old-school-runescape/official (inherits-parent-or-needs-research)
- old-school-runescape/steam (inherits-parent-or-needs-research)
- openarena/omega (inherits-parent-or-needs-research)
- openarena/official (inherits-parent-or-needs-research)
- pixreveal/browser (inherits-parent-or-needs-research)
- pokemon-blaze-online/official (inherits-parent-or-needs-research)
- privateer-gemini-gold/openprivateer (inherits-parent-or-needs-research)
- privateer-gemini-gold/official (inherits-parent-or-needs-research)
- risk-of-rain-2/official (inherits-parent-or-needs-research)
- risk-of-rain-2/alloyed-collective (inherits-parent-or-needs-research)
- space-station-14/frontier-station (inherits-parent-or-needs-research)
- space-station-14/official (inherits-parent-or-needs-research)
- star-wars-galaxies/infinity (inherits-parent-or-needs-research)
- star-wars-galaxies/legends (inherits-parent-or-needs-research)
- star-wars-galaxies/restoration (inherits-parent-or-needs-research)
- star-wars-galaxies/official (inherits-parent-or-needs-research)
- star-wars-galactic-battlegrounds-saga/expanding-fronts (inherits-parent-or-needs-research)
- star-wars-galactic-battlegrounds-saga/official (inherits-parent-or-needs-research)
- strikers-club/strikers-club-steam (inherits-parent-or-needs-research)
- strikers-club/strikers-club-pro (inherits-parent-or-needs-research)
- team-fortress-2/tf2-classified (inherits-parent-or-needs-research)
- team-fortress-2/open-fortress (inherits-parent-or-needs-research)
- team-fortress-2/official (inherits-parent-or-needs-research)
- teeworlds/ddnet (inherits-parent-or-needs-research)
- teeworlds/official (inherits-parent-or-needs-research)
- theme-hospital/official (inherits-parent-or-needs-research)
- tomb-raider-123/desktop-native (inherits-parent-or-needs-research)
- tomb-raider-123/official (inherits-parent-or-needs-research)
- triplea/triplea-portable (inherits-parent-or-needs-research)
- triplea/official (inherits-parent-or-needs-research)
- valorant/official (inherits-parent-or-needs-research)
- valorant/epic (inherits-parent-or-needs-research)
- war-thunder/gaijin-client (inherits-parent-or-needs-research)
- war-thunder/official (inherits-parent-or-needs-research)
- wolfenstein-enemy-territory/et-legacy (inherits-parent-or-needs-research)
- wolfenstein-enemy-territory/truecombat-elite (inherits-parent-or-needs-research)
- wolfenstein-enemy-territory/official (inherits-parent-or-needs-research)

## Remaining base research queue (post-rollout)

These 63 entries are unresolved classifications, not 65 proven missing save files. First identify local progression versus service-owned progression, then verify shipped platform/build and narrowly scoped files from primary evidence. Never upload whole account/profile roots to resolve an unknown. Existing per-game research notes in the inventory remain applicable.

- 2045-drone-aces
- 8bit-killer
- aneurism-iv
- alien-swarm
- among-us
- battlefield-1942-anthology
- boll-deluxe
- bombsquad
- castlevania-revamped
- citadel-remonstered
- core-keeper
- counter-strike-source
- deadeus
- diablo-hellfire
- dont-starve-together
- dota-2
- double-dragon-trilogy
- dragons-dogma-online
- drift-legends-2
- dungeon-keeper-gold
- f-e-a-r-platinum
- fountains
- flightgear
- goldeneye-source
- goose-goose-duck
- ground-control-2-operation-exodus
- hawken-hawkening
- hurry-curry
- hydorah
- hypersomnia
- marvel-snap
- medal-of-honor-retro-remake
- metal-slug-awakening
- once-human
- openarena
- openciv3
- outrun
- palia
- pinball-fx
- project-celeste
- red-eclipse
- regular-human-basketball
- relic-hunters-zero-remix
- renegade-x
- risk-of-rain-2
- shadow-warrior-classic-complete
- slapshot-rebound
- soccer-brawl
- sport-animals
- star-wars-fate-of-the-galaxy
- star-wars-galactic-battlegrounds-saga
- starbound
- strikers-club
- sudden-strike-2-gold
- super-sidekicks
- the-king-of-fighters-97-global-match
- the-spike-cross
- theme-hospital
- tomb-raider-123
- veloren
- visual-pinball-x
- wings-of-dawn
- wreckage

## Validation performed

Parsed both JSON documents; reconciled slug uniqueness and live membership, explicit edition override/opt-out classifications, exact equality for the six corrected candidates, and catalog/platform support using the current saveLocations API. This is read-only configuration/source validation, not filesystem round-trip or gameplay testing.

## Wave A follow-up (2026-12-07; inventory unchanged)

Prepared platform/scripts/catalog-waves/reliability-saves-wave-A.json with four game operations: TripleA macOS; openSEEK Linux; OpenHV macOS; Widelands macOS/Linux. Each operation guards the exact current launcherInstall.fixes object and preserves all existing sibling fields and platform recipes. Nothing was written to pending.json or the DB.

Detailed immutable source receipts, six public feed bodies, omitted-target reasons and native Unknown Horizons research recipes are in reliability-saves-wave-A-research.json. TripleA Windows is omitted: unsigned Windows remains 0.3.246 without either selector; signed Windows is 0.3.250. Both macOS and Linux admin/public feeds match 0.3.250. The release source and version-bump ancestry support the selectors, but the release-mirroring tag is not a binary build attestation; installers were not inspected or published. Public release notes contain no detailed selector changelog. Parent must review this evidence limitation before activation.

OpenHV Linux is omitted because its XDG_CONFIG_HOME default and modern/legacy/portable precedence cannot currently be represented faithfully by the same simple profile. Unknown Horizons native macOS/Linux roots and sqlite filters are documented but excluded from operations: current catalog installs the Windows build and includes Wine paths. Do not infer native save coverage from the advertised platform list.

Offline parse/model validation, exact live expected-value checks and five simulated-platform file-selection/copy/restore fixtures passed. Existing settings remained untouched. These are synthetic checks on Windows, not native platform or gameplay tests. No further inventory edits were made in this follow-up.
