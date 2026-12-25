# Co-op campaign previews

The 32 entries in [coopStories.mjs](../platform/public/library-owned/coopStories.mjs) are three-stop editorial routes. Some originals are much longer, branch, or generate their terrain. The selected stops and the illustrated route express an itinerary. The scenario victory conditions in the game take precedence. The team size is the featured roster. It need not be the engine limit.

Both clients use the same catalog keys and read the preview API. Live campaigns use a separate allowlist. Never authorize a start from the game slug of a preview. Mindustry has both kinds of entry. Sample boards have no evidence or user IDs.

## Footage and attribution

Each entry records the author, upstream URL, version, required packages and capture source. PlayBound wrote the dispatches and illustrated the banners. Samples are silent H.264 videos from disposable Linux game sessions, with the PlayBound title over the opening seconds. They contain no player recordings.

* [The Battle for Wesnoth 1.18.5](https://github.com/wesnoth/wesnoth/tree/1.18.5) and [1.18 add-ons](https://addons.wesnoth.org/1.18/). 27 routes cover 26 add-ons including the two SeaFire campaigns. The last is World Conquest. These are AI skirmishes in the game engine. We adapted map excerpts for consistent camera framing and two keeps, filled unsupported terrain with stock tiles and used stock factions. World Conquest uses The Freelands as a demonstration. No third-party WML or scenario scripts run in PlayBound.
* [Freedoom 0.13.0](https://github.com/freedoom/freedoom/releases/tag/v0.13.0). The two IWADs supply their own DEMO1 inputs played through Chocolate Doom. See [copyright and redistribution notice](../platform/public/library-owned/freedoom-COPYING.txt). Live co-op needs separate testing with Zandronum.
* [Mindustry 160.9](https://github.com/Anuken/Mindustry/releases/tag/v160.9). Ground Zero and Onset were filmed in the desktop game with staged waves and units on each planet. The game capture and the example statistics are independent.

## Recut a sample

Use a dedicated Linux render machine with a private virtual display per engine. Record only developer-controlled game footage. Keep raw files outside the public folder and private match pipeline. On a checkout with Node, FFmpeg with libx264 and drawtext, and ffprobe, run the offline tool. The optional final argument selects the game rectangle within the recording.

    node platform/game-host/recaps/coop-preview.mjs coop-erekir /tmp/onset.mp4 /tmp/review 2 17 896:504:192:110

Review both files before copying them into platform/public/library-owned/recaps. Check framing, action, readable credits and the matching source version. The renderer validates duration and decodes the result before exporting. No render work runs on the website or the player’s machine.

## Before allowing signups

In Admin → Events → Campaigns, choose the campaign in the asset checklist. It checks only the chosen route on demand. A successful preview check says nothing about granting room access.

1. Check campaign-specific distribution permissions, package versions, map IDs and dependencies.
2. Prove the host can identify the roster and read an authoritative victory or loss on each selected stage. Verify human side changes and carryover for Wesnoth, the actual WAD and map exit for Freedoom, and planet and sector capture for Mindustry.
3. Verify score attribution, reconnect, retry, persistence, progression and the final report with real clients.
4. Review the separate [private recap gates](campaign-recaps.md) before offering automatic player highlights. These samples never unlock that feature.
