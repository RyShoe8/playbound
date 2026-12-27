# Edition and mod review, 27 December 2026

The admin inventory contained 441 games, 276 authored editions (190 public, 84 hidden, 2 unlisted) and 573 mods (519 published, 28 draft, 26 testing). The launcher feed is a subset and contains additional virtual editions. This was a metadata and installation-path audit. It does not certify gameplay or save compatibility.

## Player choices

The first Windows rollout pairs Modern Morrow with OpenMW, and pairs the following builds with their base games. These are Paragon Engine, Julius, CorsixTH, JGR's Patch Pack, GC2 Essentials, KeeperFX, OpenGangsters, Daggerfall Unity, UQM HD, OpenRCT2 and Zero Hour Unbound. Each keeps its install, URL, visibility and version. Hidden and testing records remain subject to the existing access rules.

The launcher remembers the default on the current device. Turning an engine off returns to the paired build. Explicit edition launches keep their original target. Keep separate saves unless the author confirms compatibility.

Managed OpenMW content and supported Jedi Outcast packs can be switched independently. A managed OpenMW entry must match the installed plugin files and the exact engine configuration. Back up saves and follow the mod author's removal instructions before disabling content. Modern Morrow is a separate engine build. It does not contain Bonds of Loyalty.

## Morrowind release check

Bonds of Loyalty 4.0 by [redeWWeder](https://www.nexusmods.com/morrowind/mods/61078) is a separate add-on. The author allows redistribution with credit. The original ZIP has SHA-256 `360cb6db6284ddca8600dc3ed8d014b750ab38f26d3925cca5436999dc62c986`. Keep its three root entries together in the same managed block. Use OpenMW 0.52 for the author-supported setup.

On Windows, test in an isolated profile with owned Morrowind, Tribunal and Bloodmoon data. Verify the recruitment screen opens and closes using the command wheel trigger. Quit, disable the pack, and start a new game to verify no companion content loads. Re-enable and compare the configuration with the original enabled file. For a continuing character, first use **Clean this save of the mod** in the mod's script options, wait for confirmation and save separately before disabling.

[Modern Morrow 0.1.2](https://github.com/DurhamG/modern-morrow/releases/tag/v0.1.2) reports OpenMW 0.53.0. The same smoke test passed on this fork, but full companion progression is unverified. Its stock configuration omits the ashstorm and blight cloud limits. The Windows catalog recipe supplies both through launch arguments without editing settings. Recheck the outdoor Balmora load and the engine log on each version change. Remove the arguments when the upstream package provides both values.

## Overlap review

| Game | Overlapping records | Decision |
| --- | --- | --- |
| OpenRA | Tiberian Dawn HD, Combined Arms, OpenE2140 | Keep existing edition links and mod installation routes. |
| OpenRA | RA2 | Red Alert 2 and Romanov’s Vengeance are distinct. Preserve the alias exception. |
| Luanti | Exile, VoxeLibre, NodeCore, Mineclonia, Asuna | Separate games with their own worlds. Keep game selection. |
| Morrowind | Tamriel Rebuilt | Preserve the edition and mod routes. Only switch a matching managed install, with a save warning. |
| StarCraft | ShieldBattery | Keep the separate client. |
| The Elder Scrolls Arena | OpenTESArena | Keep the separate engine. |
| Freedoom | GZDoom | Keep the separate engine. |

The existing mod-to-edition resolver avoids a second virtual listing for a matching visible edition. Keep the mod route when the edition is hidden. Never infer a switch from a matching name.

Of 573 mods, 309 had one-click install metadata and 264 relied on external installation. 563 had no classification. Do not rename or bulk-convert these. For the next group of visual and audio packs, first verify file ownership, load order, collisions, update behavior and removal on an existing install. An archive that overwrites shared files needs a reversible overlay or a separate install before it can offer a switch.
