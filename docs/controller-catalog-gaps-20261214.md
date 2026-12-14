# Catalog games with no controller answer (Dec 14 2026)

Source: features export of Dec 14 2026 (`docs/catalog-reviews/playbound-features.json`). 41 games had no
`hasControllerSupport`, no controller word in features/tags and no launcher registry entry
(`launcher/services/gameControllerConfig.js`).

## Why earlier controller work missed them
- Dec 12 research (`docs/controller-*-20261212.json`) covered the 70 storefront starter slots for imported
  store games, not catalog games.
- The control batches (`platform/scripts/control-batches/`) wrote `controls.schemes` for catalog games. Most
  documented only the keyboard scheme, and edition lists ignored schemes entirely until PR 127, so a documented
  controller scheme never reached the launcher's chooser.

## Wave `controller-support-gaps-20261214`
- **true**: castlevania-simons-destiny (GZDoom reads pads), caravan-sandwitch (Steam players confirm Xbox pads
  work in game), league-of-legends (native PC controller support, Apr 2026 WASD update).
- **false** (mouse/keyboard or browser-board designs): beyond-all-reason, zero-k, opents,
  chris-sawyers-locomotion, simcity-2000, reticulating-splines, syndicate-wars,
  star-wars-empire-at-war-gold-pack, project-celeste, eve-online, cityrt, property-rush, poolsim,
  gamebuddies-io, deponia (Steam declares no controller), bigboard (touch devices).

## Already covered without a flag
- Documented controller scheme (works after PR 127): pokemon-dawn-of-darkness, red-eclipse, tomb-raider-123.
- PlayBound Controls profile (chooser shows via the profile): 8bit-killer, meteorite, panzer-marshal,
  theme-hospital, tinywind, unknown-horizons, widelands.

## Still unknown (needs a hands-on check, left null)
dota-2, lord-of-the-rings-online, planetside-2, shadow-warrior-classic-complete, star-wars-jedi-knight-ii,
unfortunate-spacemen, sport-animals, tung, steel-legions, unmech3, resident-evil-containment, wreckage.
Steam pages for unfortunate-spacemen, sport-animals and tung declare no controller support; the rest have no
clear public statement.
