# Edition save coverage H

15 requested editions reviewed. Save-only guarded fixes; no database writes. Source/static and synthetic validation only; not gameplay tested.

Each operation guards only installConfig.playbound_installer.fixes and preserves all sibling installation fields and existing non-save fixes. Provider-managed and safe-inherit outcomes do not alter rows. The capability gates fail closed in old clients; no host-native rules for Windows/Wine installs.

## brawlhalla/brawlhalla-steam — provider-managed

Both actual installConfig values select Steam app 291550. No durable local campaign; no local preference/auth copy and no edition mutation needed. Base public fixes null.

Evidence: [brawlhalla](https://cms.brawlhalla.com/news/cross-progression/).

## brawlhalla/brawlhalla-competitive — provider-managed

Both actual installConfig values select Steam app 291550. No durable local campaign; no local preference/auth copy and no edition mutation needed. Base public fixes null.

Evidence: [brawlhalla](https://cms.brawlhalla.com/news/cross-progression/).

## everquest/project-quarm — provider-managed

Account/server owns character progression. Local UI/controls/log exports excluded. Public base fixes null; no conflicting save override. No edition mutation needed.

Evidence: [quarm](https://quarm.guide/installing-the-game).

## everquest/project-99 — provider-managed

Account/server owns character progression. Local UI/controls/log exports excluded. Public base fixes null; no conflicting save override. No edition mutation needed.

Evidence: [p99](https://www.project1999.com/forums/showthread.php?t=212866).

## dune-legacy/playbound-edition — recipe

Actual 0.99.5 Windows/macOS and 0.99.3 Linux routes; native Mac/Linux capability gates old clients/Wine. Standard Linux root corroborated manual; no DuneCity inheritance.

Evidence: [dune](https://github.com/VR48/dunecity/tree/0494d7a6ec50670684a668ed700b879f6cb1925b), [dune-manual](https://dunelegacy.sourceforge.net/website/manual.html).

## dune-legacy/dunecity — recipe

Only Windows asset selected by actual edition recipe; no inherited classic saves. Co-op setup is inseparable progression, not login data. Configs/logs/workshop caches excluded.

Evidence: [city](https://github.com/VR48/dunecity/tree/294d0c94d4f47dc82f7e8ecc7ce31630d95bd79b).

## freedoom/gzdoom — recipe

g4.14.2 Windows and macOS actual asset patterns; Windows known-folder resolver gate also prevents old-client path guessing. Nonportable defaults only; exact portable selector requires writable portable-INI precedence, not existence fallback.

Evidence: [gz](https://github.com/ZDoom/gzdoom/tree/99aa489d09015a95bb78df2b30ede29f328cc874).

## freedoom/zandronum — recipe

Actual 3.2.1 Windows archive; source proves writable executable root. Exact-dot ancestor gates old clients. No native route supplied.

Evidence: [zand](https://github.com/TorrSamaho/zandronum/tree/28f736fb3f77bf0b767ec5468191bc05d0fccbb9).

## freedoom/dsda-doom — recipe

Actual v0.30.2 Windows archive. IWAD subtrees selected, not other Doom games; cfg/demos/logs excluded.

Evidence: [dsda](https://github.com/kraflab/dsda-doom/tree/f981b6d7b04bc6e513fe3aa49a65f006fd7eef68).

## freedoom/ashes-2063-standalone — blocked-safe

Explicitly stop invalid base inheritance. Need static shipped 1.51 batch/config/engine inspection to resolve effective save_dir and episode ownership; metadata alone cannot choose a root. Both refer to the same package, not GZDoom g4.14.2.

Evidence: [ashes](https://www.moddb.com/downloads/ashes-stand-alone-version-101), [ashes-layout](https://www.gamersonlinux.com/forum/threads/ashes-gzdoom.5179/).

## freedoom/ashes-2063 — blocked-safe

Explicitly stop invalid base inheritance. Need static shipped 1.51 batch/config/engine inspection to resolve effective save_dir and episode ownership; metadata alone cannot choose a root. Both refer to the same package, not GZDoom g4.14.2.

Evidence: [ashes](https://www.moddb.com/downloads/ashes-stand-alone-version-101), [ashes-layout](https://www.gamersonlinux.com/forum/threads/ashes-gzdoom.5179/).

## freedoom/pirate-doom — blocked-safe

Public route downloads mod content only; selected GZDoom version, IWAD and root are unspecified. Need actual executable/launch configuration and mod-specific save ownership before selecting a shared GZDoom folder.

Evidence: [pirate](https://www.moddb.com/mods/pirate-doom/downloads/piratedoom-v-18-fixed), [gz](https://github.com/ZDoom/gzdoom/tree/99aa489d09015a95bb78df2b30ede29f328cc874).

## ground-control-anthology/playbound-connect — safe-inherit

Exact GOG Anthology install route; no engine replacement or save override. Inherits public win32 data/games game* filter. No Mac/Linux native route; custom/virtualized roots remain excluded.

Evidence: [ground](https://www.gog.com/en/game/ground_control_expansion).

## heroes-of-might-and-magic-3-complete/wog — blocked-safe

Stop base Games/**/* inheritance. External ERA installer can target same root as original/HotA; .gm1/custom sections require source-proven content discriminator or separately bound installation before claiming WoG-only campaign ownership. No auth/preferences copied.

Evidence: [era](https://github.com/ERA-Projects/era-project-eng/tree/a7e29ec3258c34e0750dd2654514a0845c085f91), [era-format](https://h3era.github.io/ERM-Help/ERA/new_events.htm).

## holocure/playbound — recipe

Exact installed data.win/version.ini corroborate current public game ZIP and tested mod v1.4.1. Both editions share real local progress, but snapshots retain edition identity. Linux/Wine and macOS unsupported without runtime-prefix ownership.

Evidence: [holo](https://sites.google.com/view/holocure/more), [holomod](https://github.com/PippleCultist/HoloCureMultiplayerMod/tree/fdb81085e23715768615edb5bc200acece6c15e1).

## Scope limits

Default-profile coverage does not resolve player-customized roots. GZDoom portable mode and Zandronum read-only fallback are excluded explicitly; no existence-based fallback misrepresents engine precedence. DuneCity co-op INI records include mission setup and absolute checkpoint references, so checkpoint auto-resume is same-root only. No login credentials or separate controls/settings are selected. Complete public install/edition responses and pinned source findings are in the adjacent research JSON.

Ashes transport attempts: official ModDB metadata and mirrors page accessible via browser search transport; OS-trust Invoke-WebRequest for download and explicit mirror returned HTTP403. No TLS checks disabled. Actual blocker is unresolved shipped launch/config save ownership, not absence of documentation.

Validation: 10 synthetic tests passed; all 10 operations passed offline wave/model/launch-fix schema validation. No database writes, pending-file changes, or commits. Not gameplay tested.
