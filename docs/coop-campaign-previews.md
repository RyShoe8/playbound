# Co-op campaign previews

The 32 entries in [coopStories.mjs](../platform/public/library-owned/coopStories.mjs) are three-stop editorial routes. Some originals are much longer, branch, or generate their terrain. The selected stops and the illustrated route express an itinerary. The scenario victory conditions in the game take precedence. The team size is the featured roster. It need not be the engine limit.

Both clients use the same catalog keys and read the preview API. Live campaigns use a separate allowlist. Never authorize a start from the game slug of a preview. Mindustry has both kinds of entry. Sample boards have no evidence or user IDs.

## Footage and attribution

Each entry records the author, upstream URL, version, required packages and capture source. PlayBound wrote the dispatches and illustrated the banners. Samples are silent H.264 videos from disposable Linux game sessions, with the PlayBound title over the opening seconds. They contain no player recordings.

* [The Battle for Wesnoth 1.18.5](https://github.com/wesnoth/wesnoth/tree/1.18.5) and [1.18 add-ons](https://addons.wesnoth.org/1.18/). 27 routes cover 26 add-ons including the two SeaFire campaigns. The last is World Conquest. These are AI skirmishes in the game engine. We adapted map excerpts for consistent camera framing and two keeps, filled unsupported terrain with stock tiles and used stock factions. World Conquest uses The Freelands as a demonstration. The clients load the original add-ons through Wesnoth. The host reads synchronized results without running add-on code.
* [Freedoom 0.13.0](https://github.com/freedoom/freedoom/releases/tag/v0.13.0). The two IWADs supply their own DEMO1 inputs played through Chocolate Doom. See [copyright and redistribution notice](../platform/public/library-owned/freedoom-COPYING.txt). Live rooms use Zandronum 3.2.1 and the matching Freedoom WAD.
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

## Running the campaign integration

The site and agent share [campaignRoutes.json](../platform/game-host/campaignRoutes.json). Each entry pins the server build, the exact human roster size and three ordered scenario IDs. These are three-mission routes through the games. Longer originals can continue in the game outside PlayBound.

1. Install the updated agent and enable the existing campaign room switches in the test environment. The site and host both use PLAYBOUND_CAMPAIGN_ROOMS=1. The site also needs the party feature.
2. Every route is open by default. To limit an agent, set PLAYBOUND_VERIFIED_CAMPAIGNS to a comma-separated list of exact route keys, for example `coop-erekir,coop-serpulo`. The agent also checks the installed files against the tested builds. A new game build needs new checksums and validation. The Wesnoth reader needs /usr/bin/bzip2.
3. Use a matching launcher with the shared UI files synchronized. Campaigns are on unless an admin turns them off under Admin → Events → Campaigns. Start as the leader of a party with the required number of signed-in players. Readying a partial team must never start the mission.
4. Complete the checks above on that route, then enable that key on the production agent and use the individual admin switch. To stop new groups, use the admin switch alone. Keep the host key available while existing crews finish.

### Wesnoth client compatibility

The server stays pinned to the tested binary and checksum. Campaign rooms use the same `versions_accepted="1.18.*"` as regular multiplayer. The launcher checks the client's 1.18 series independently of the server patch. Campaign add-on versions and dependencies still apply.

Deploy the updated game-host agent before publishing the launcher. New rooms pick up the compatibility rule at creation. To verify a client patch, join a fresh room with two clients, enable PlayBound tracking and finish a scenario. Check the server replay for one synchronized `pb_crew_v1` record matching the scenario, outcome, player seats and activity counts.

### Evidence and carryover

- Wesnoth uses the local add-ons folder reported by the client. The launcher adds the PlayBound tracking modification, which the leader enables. The launcher installs the campaign and the add-ons listed for it in campaignRoutes.json, and leaves copies the player installed alone. The leader saves the next scenario and loads it in the next lobby. Reassign the human sides to the current seat names. On victory or defeat, the modification synchronizes scenario, roster, side actions and the World Conquest ordinal. Wesnothd saves the replay on scenario transition or when the game closes. A missing synchronized record leaves progress unchanged. The server relays player-hosted games, so these results are for cooperative progression, never competitive adjudication.
- Freedoom runs the exact phase with a shared ACS tracker. Its server records attack presses, deaths and active seconds. The expected next map must load after both exit records. The launcher and server use the same pk3 from campaignTracker.json. To regenerate it, compile campaignTracker.acs with ACC 1.60 and its standard includes. Store the object at acs/pbcrew.o and a LOADACS text lump containing PBCREW followed by a newline at loadacs.txt in a ZIP. Encode that ZIP in the pk3 field as base64. The test-only exit script is excluded.
- Mindustry loads a fresh native sector for each mission. Players use their assigned /pb codes to claim seats. Progress pauses without the full crew. The tally uses block construction, removal and player-controlled unit deaths. Sector capture advances the crew. Core loss allows a retry. The campaign saves completed objectives, not a persistent cross-sector factory.
