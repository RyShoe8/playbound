# Campaign verification

In [Integration status](https://playbound.club/admin/games/integrations), choose **Campaign verification**. The campaign view includes Published, Ready and Testing together. Filter by result source to work through games that share a reader. Open a game for the next check. The report reads the catalog and does not change publishing, hosting, sales or campaign creation permissions.

## Next campaign integrations

Choose **Queued for implementation** in the assessment filter. A queued game keeps its technical assessment until the evidence changes. Remove its `queued` flag from the audit once implemented.

1. **SRB2Kart**. Capture the full final order once per race, bind each kart to its signed-in player, handle disconnects and exclude spectators and bots. Test duplicate results ticks and rematches.
2. **GoldenEye: Source**. Confirm the game mode exposes final team scores and stable Steam IDs. Aggregate completed rounds by map and test warmups, restarts and team changes.

## How to make a decision

| Assessment | What it means |
| --- | --- |
| Verified | PlayBound accepted a real match with the current reader, edition, build and template. |
| Supported | A viable route exists. A missing collector, identity binding or match test can still block play. |
| Partial | Some data is available. The next check identifies what is missing. |
| Needs review | The source is a lead. It has yet to establish an authoritative result. |
| Unsupported | The current route lacks a credible result or a repeatable objective. Recheck if the integration changes. |
| Not applicable | No network multiplayer route is known for this title or its editions. |

Keep one research record per catalog slug in [campaignAudit.json](../src/lib/events/campaignAudit.json). References may establish only the game or mode. Cite a primary technical source where available. Record the intended mode, what to inspect and the narrowest unresolved test. Never write Verified there.

## What to collect

1. Reserve the exact map or world, edition, build, start window and attempt. Bind PlayBound members to stable provider or host accounts and sides before play. Capture bots and spectators separately. Disconnects and reused server slots must preserve that binding or invalidate the result.
2. Record a unique match ID, start and end, participant roster, and authoritative objective. Require both ticket totals for territory, full placement for racing, a world identifier and before/after values for progress, and the expected mission objective for co-op. Use the winning side or explicit draw for strategy and team play.
3. Test an incomplete recording, an unrelated match, a repeated attempt and a changed build. Check the stored standings after a retry. Verify that stale inventory and old results cannot qualify the new build.

## Readers

- **Hosted pilots** use the dedicated room runner. ET Legacy reads a closed objective scoreboard. OpenRA reads a completed Red Alert duel with two linked profiles. Test starts and bot fixtures do not establish live proof.
- **Hosted co-op** uses the same party runner. Mindustry and Factorio have three independent stages. All two to six signed-in players must ready up before a room starts. [Stage definitions](../game-host/campaignCoop.json) are shared by the server and website.
  - Mindustry 160.9 uses Fork, Maze and Fortress. Each player enters their own private `/pb` code in the game. The wave timer starts once every seat is claimed. A surviving core after the target wave clears earns the chapter. A lost core with the whole crew present records a missed objective.
  - Factorio 2.1.28 uses a fresh freeplay scenario each time. Players give their Factorio usernames at ready-up. The server uses a whitelist and Factorio account verification. It checks [item production](https://lua-api.factorio.com/latest/classes/LuaForce.html) for the player force and writes the result only for the complete crew. No existing subscriber save is reused.
- **Server logs** cover OpenArena, Counter-Strike Source, Team Fortress 2 and Xonotic. Supply one closed result segment and the server's connection-to-account mapping. For [Xonotic](https://github.com/xonotic/xonotic/wiki/Event-logging), capture the final CTF or TDM event block from `:scores:` to `:end`, with side IDs 5 and 14. Score snapshots cannot qualify.
- **Provider records** cover [OpenDota](https://docs.opendota.com/), [League](https://developer.riotgames.com/docs/lol) and [VALORANT](https://developer.riotgames.com/docs/valorant). Keep approved provider keys on the server in RIOT_LOL_API_KEY or RIOT_VAL_API_KEY. Red Eclipse takes a completed match history record from the server. Never infer player identity from a display name.
- **Normalized exports** are required for Battlefield 1942, LibreCorsa, RVGL online, Minecraft Java, Luanti and Wesnoth. [campaignFormats.ts](../src/lib/events/campaignFormats.ts) describes the expected data. These templates still need game-specific collection.

The general [series service](../src/lib/events/campaignSeries.server.ts) can test all 16 three-stage templates. A custom callback can evaluate recordings but cannot grant verification. The party flow uses dedicated room reports for Mindustry and Factorio and a separate Riot reader for VALORANT. Confirm each game’s build, edition and template against the stored results. A successful server boot is a smoke test only.

## Rollout and VALORANT

1. Ship the agent, including both campaignCoop files, before enabling the UI. Use the normal server installer. Enable PLAYBOUND_CAMPAIGN_ROOMS=1 on the host and website only for the intended rollout. The party UI must also be enabled. Ship the matching launcher separately. Verify an actual signed-in party can launch, reconnect, complete a chapter and release its room.
2. Register the application and obtain [Riot Sign On production approval](https://developer.riotgames.com/docs/valorant). Register the exact callback `https://playbound.club/api/auth/riot`. Set RIOT_CLIENT_ID, RIOT_CLIENT_SECRET, RIOT_VAL_API_KEY and RIOT_REDIRECT_URI in Vercel. Keep the credentials off the launcher and game host.
3. Each player signs into PlayBound and consents at /events/riot. The callback stores the Riot player identifier and link date, never an access token. Unlinking stops new checks. The leader selects the Riot shard. Create a ten-player party, ready up, and play a Standard custom match on the listed map with the assigned sides. Riot hosts the lobby. PlayBound checks the leader's recent history for up to three hours and verifies the full roster and final score against Riot. Match visibility and private lobby API coverage need testing with the approved application. A missing or mismatched game version prevents promotion to Verified.
4. Verify that an unrelated lobby, earlier game, ranked match, missing consent or substituted player never scores. Retry once after a valid result to check duplicate handling. Unlisted event URLs can be shared, so communicate the visibility of campaign statistics before sign-in.

## Test a recording without changing production

Run from the platform directory.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts docs/campaign-review-example.json
```

Use a private copy of [the example](campaign-review-example.json) for other games. Times are Unix milliseconds. Use `kind` of `log` with a connection map, `provider` with the provider JSON as body, or `export` with a normalized round as body. To request a supported provider match directly, omit record and append `--lookup`. Riot also needs the region. The checker prints a summary without player names, writes no campaign and awards no credit. Keep real account IDs and recordings out of source control.
