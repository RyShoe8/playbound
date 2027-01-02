# Campaign verification

In [Integration status](https://playbound.club/admin/games/integrations), choose **Campaign verification**. The campaign view includes Published, Ready and Testing together. Filter by result source to work through games that share a reader. Open a game for the next check. The report reads the catalog and does not change publishing, hosting, sales or campaign creation permissions.

## Check automatic scoring before writing a campaign

Filter by **Automatic scoring** first. The scoring method describes what PlayBound can collect today. The separate technical assessment describes whether an integration is feasible. Check the current host build, configured provider and live account flow before authoring new chapters.

| Scoring method | Decision |
| --- | --- |
| Automatic scoring | Test a complete game, a disconnect and replay of the same result. Confirm the active edition, build and signed-in roster. |
| Match lookup only | Connect the lobby and its reserved players to the provider. A match ID typed in later is insufficient. |
| Offline files only | Connect the recorder to the trusted host. Keep existing private fixtures for regression tests. |
| No automatic reader | Establish an authoritative result source and implement its reader first. Leave the campaign off the shelf. |

Run `npx vitest run src/lib/events/campaignScoring.test.ts` from the platform folder to check every card against its registration. The eleven existing tester scorecards are limited to their specific game and edition. The server rejects new manual-only registrations. A provider match can advance only one campaign. A retry of the same attempt returns the original progress.

## Reviewing a party that cannot report results

Use **Campaign verification → Party reviewed · other routes open** to see the party finding, the source and the next experiment. The assessment filters still use the original technical potential. The checklist can show 21/21 when automatic campaign scoring is inapplicable to the current party. This does not qualify a campaign for release.

For a new review, inspect the client and every playable edition, trace what passes through the party, then document a concrete case where the available data cannot establish the objective or the participating humans. Record the source, date, finding and scope from `partyEvidenceScope` in `src/lib/events/campaignPartyEvidence.json`. The absence of a reader alone is insufficient. Keep unresolved host and provider research in `campaignAudit.json`.

Changes to the reviewed package or connection instructions invalidate the finding. Inspect the changes before replacing a fingerprint. A dedicated option, a registered result reader or a tracked campaign takes priority over the party review.

## Campaign testing

In [Admin → Events](https://playbound.club/admin/events#campaigns), filter by **Campaign testing**. Only admins and accounts with tester access can open these previews or use their scorecards. The Active switch allows new tests. It cannot publish a campaign that still relies on a party leader to report results.

Open the scoring check for the result source and next step. Before releasing a campaign, connect its production server or match provider, check the player identities, game version and final result against the reserved match, and verify that retries and duplicate submissions cannot advance a stage twice. Test scorecards stay separate even after automatic scoring goes live.

### Party playtests

On the [campaign page](https://playbound.club/events?filter=campaign), select **Playtest with your party**. Create a friends party or use an existing party on the exact game and edition. Invite the group and have the leader begin the playtest. For parties created here, **Open playtest scorecard** in the party takes you back. A renamed party can return through the campaign page.

The leader confirms a winner, a clear or a retry at the end of each stage. To resume later, bring the same people back on the same edition. Switching a campaign off in Admin stops new runs and replays. Current groups can still finish. An unranked scorecard lives in `campaign_playtests`. Only trusted match reports count toward integration verification, ranked progress and awards.

### Before booking a server

Open **Check the server** or **Prepare a match check** for the title. The inventory comes from the same snapshot as the dedicated server column. Match the client edition and the host entry independently. For example, TES3MP uses the Morrowind host and Reborn needs its own Battlefield 1943 host. If the inventory is stale or lacks a matching entry, refresh it before planning a test. A Rogly archive may need to be restored at startup.

For games awaiting a reader, compare a finished session with the specific interruption under **What to rule out**. Retain the original host evidence privately with a separate account and seat assignment. An installation, startup test or occupancy query cannot establish who won.

### Provider reservations

For Dota 2, League of Legends and Hawakening, use the private reservation format below and the lobby’s assigned match ID. **Check a provider match** lists the identity and team requirements. Run `--preflight` once the ID is assigned. It validates the request locally without a key or network request. Run `--lookup` only after the game ends. This contacts the provider and does not award progress. Keep Riot credentials in the operator environment.

### Offline result checks

In **Campaign verification**, expand **Prepare a match check** for the supported edition, setup, required files and command for that game. The same instructions are available on the game's integration checklist. Work in the platform directory. Keep the reservation, player IDs and recordings outside the repository.

Before play, create a private reservation from the room assignment. Include `game`, `edition`, `build`, `map`, `match`, `attempt`, the permitted time range (`startedAfter` and `endedBy` in Unix milliseconds), and a `roster` array with `account`, `id`, `team`, `side` and `bot: false` for every player. Include the game's goal or pinned public key where required. Omit `record`. Never derive the roster from the result itself.

```sh
node --import tsx scripts/check-campaign-result.ts reservation.json --preflight
```

Preflight checks the reservation and prints the ordered arguments for the file reader. It never opens a recording, contacts a host or writes a recorder order. If a preparation step is shown, run it once in the appropriate private recorder directory before the match. After the match, replace the example paths and any `START_MS END_MS` placeholders with the independent observation times and files. Both the preparation step and the file import recheck the reservation. Keep the original bytes. A successful import checks the sample only. Live certification still needs a trusted match bound to the reservation, including disconnect and duplicate-result checks.

Examples for the official editions of the Source games, Red Eclipse and LibreCorsa follow.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$FINAL_LOG" "$ROOM_JSON"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$MATCHES_JSON"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$RACE_JSON" "$GRID_JSON"
```

- **LibreCorsa** uses the third command for offline review only. Use `librecorsa`, `official`, the build, track ID and race ID from the [league export](https://github.com/librecorsa/librecorsa/blob/main/docs/LEAGUES.md). Before the race, record each car number and PlayBound account independently in a private grid file such as `{"attempt":"a1","raceId":"r1","entries":[{"number":"07","account":"a"},{"number":"7","account":"b"}]}`. Preserve leading zeroes. Use the final private room export for a fixed number of laps with human finishers on the same lap. The check compares the grid and finishing order against the reservation. The export time cannot establish the finish time or identify the host. The check cannot award credit.
- **Counter-Strike: Source and Team Fortress 2** use the first command. Supply the collector’s last two team totals followed by the log close line. Check a full 15 rounds on de_dust2, de_inferno or de_nuke (CT and TERRORIST) or first to two on koth_viaduct, koth_sawmill or koth_king (Red and Blue). Keep sides fixed. The private room record must independently report `game`, `map`, `build`, `attempt`, `match`, `started` and `ended` in Unix milliseconds for the two times, `completed: true` and a `slots` array. Each slot has a numeric `slot`, SteamID64 string `account`, `side` and `bot: false`. Discard warmups, restarts and substitutions before collecting a completed game.
- **Red Eclipse** uses the second command with the server’s [GET /matches](https://redeclipse.net/docs/Web-API-Guide) array. Record the reserved map and end time in seconds as `map-ended` for the match ID. Play standard team deathmatch with one signed-in player per side (`alpha` and `omega`) and no mutators. A draw requires another game.

- **Rainbow Six Siege** uses the second command with the complete match folder exported to JSON by [r6-dissect](https://github.com/redraskal/r6-dissect). Use `rainbow-six-siege`, `official`, the numeric code version as a string, map name and match UUID. Bind ten distinct profile UUIDs to the two team indices (`"0"` and `"1"`). The check accepts online custom Bomb matches with 12 regulation rounds and three available overtime rounds. It requires a consistent first-to-seven finish in regulation. It rejects partial exports, changes to the roster and overtime. The timestamps establish round starts only, so the command returns `finishTimeVerified: false`.

These checks test the file formats. Production still needs a trusted collector that binds the server, build, players and result to one attempt and prevents reuse. Keep these games off the campaign shelf until then.

## Next campaign integrations

Choose **Queued for result verification** in the assessment filter. A queued game keeps its technical assessment until the evidence changes. Remove its `queued` flag from the audit once implemented.

1. **Project Reality: BF2 — Last Convoy**. Play three conquest rounds. The offline reader matched two sample seats and recovered the 189–0 result from the [Black Gold recording](https://github.com/yossizap/realitytracker/tree/HEAD/examples). Verify live party identities on a private server.
2. **Dune 2000 — The Second Claim**. Compare both commanders’ CnCNet reports for each duel. Collect a matching pair of real private game files and confirm the identity, match and tick fields.
3. **No More Room in Hell — Emergency Frequency**. Extract at least one player on each objective map. Verify the server event sequence, survivor identities and pickup expiration in a live session. Survival maps need separate scoring.

Also queued

1. **SRB2Kart**. Capture the full final order once per race, bind each kart to its signed-in player, handle disconnects and exclude spectators and bots. Test duplicate results ticks and rematches.
2. **GoldenEye: Source**. Confirm the game mode exposes final team scores and stable Steam IDs. Aggregate completed rounds by map and test warmups, restarts and team changes.

The **Declined** filter keeps Asheron’s Call, BZFlag, Cube 2 and Sven Co-op outside the campaign shortlist. Their technical findings and integration scores remain intact. Remove both the queued flag and priority when a queued game ships.

## How to make a decision

The Campaigns check passes once a game or edition has one campaign with everything it needs: a complete asset checklist, teams and maps, a result reader and a matching server or match provider. Real matches then test it in the wild. The first accepted result moves the assessment to Verified.

| Assessment | What it means |
| --- | --- |
| Verified | PlayBound accepted a real match with the current reader, edition, build and template. |
| Supported | A viable route exists. A missing collector, identity binding or match test can still block play. |
| Partial | Some data is available. The next check identifies what is missing. |
| Needs review | The source is a lead. It has yet to establish an authoritative result. |
| Unsupported | The current route lacks a credible result or a repeatable objective. Recheck if the integration changes. |
| Not applicable | No network multiplayer route is known for this title or its editions. |

Keep one research record per catalog slug in [campaignAudit.json](../src/lib/events/campaignAudit.json). References may establish only the game or mode. Cite a primary technical source where available. Record the intended mode, what to inspect and the narrowest unresolved test. Never write Verified there.

### Zero-K duel review

Set `side` to the zero-based ally team ID, so Team 1 on the results page uses `"0"`.
For an official human duel, save the [battle detail page with winners visible](https://zero-k.info/Battles/Detail/2564922?ShowWinners=True)
and its original manual replay download. Use a reservation made independently of the evidence.
Set `game` to `zero-k`, `edition` to `official`, `match` to the decimal battle ID and `build` to
the full game version including `Zero-K v`. Use the exact map name, UTC millisecond time bounds
and each player's numeric Zero-K profile ID as the account string.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$BATTLE_HTML" "$REPLAY_SDFZ"
```

The offline check compares the report with the [Spring demo header](https://github.com/beyond-all-reason/spring/blob/BAR105/rts/System/LoadSave/demofile.h),
starting roster and winning ally. It rejects unsupported page formats, mismatched clients, draws, bots
and unfinished recordings. It never awards credit. Account ownership, attempt binding and the exact
finish time still need independent verification. Keep captures private because replays include player data.

### Beyond All Reason duel review

Pair an [official duel record](https://api.bar-rts.com/replays/b2f7366b1edeb61087d16526a1d6e4ea)
with its original Spring replay. Keep both private. Reserve two human opponents independently,
with distinct account IDs and teams. Record the alliance’s `allyTeamId` as the `side` string. Player slots and team IDs can differ from the alliance ID. Use `beyond-all-reason`, edition `official`, the 32-character
replay ID, exact game version, map script name and UTC millisecond bounds.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$BATTLE_JSON" "$REPLAY_SDFZ"
```

BAR identifies players by `accountid`, while Zero-K uses `lobbyid`. A commander's player slot,
team and alliance can all have different numbers. Match the winner by alliance and exclude
spectators. Only normally completed, undisputed, unhandicapped human duels qualify for review.
This command cannot verify account ownership, bind a PlayBound attempt, establish an exact
finish time or award campaign credit.

### Freeciv, Teeworlds, Jedi Outcast and Quake III team review

Use the reservation and a separate observation from the room operator. Keep this material
private. Record the match and attempt IDs, map, build, UTC millisecond times and a seat for
every participant. For example, a two-player room might have this observation.

```json
{
  "match":"round-5", "attempt":"run-3", "map":"ctf_yavin", "build":"deployment-7",
  "started":1798761600000, "ended":1798761900000,
  "seats":[
    {"slot":0,"account":"pilot-1","team":"red","bot":false},
    {"slot":1,"account":"pilot-2","team":"blue","bot":false}
  ]
}
```

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$OBSERVATION_JSON" "$FINAL_REPORT"
```

- For `teeworlds`, use `official`, build `0.7.5`, and a clean TDM or CTF match.
  Supply one little-endian [serialized server snapshot](https://github.com/teeworlds/teeworlds/blob/0.7.5/src/engine/shared/snapshot.cpp)
  at GAMEOVER as `FINAL_REPORT`. Extract a complete reconstructed frame using a server-side
  demo decoder. Compressed demos, delta frames and DDNet recordings are incompatible.
  Append a third path after `"$FINAL_REPORT"` for a UTF-8 file with every
  [team_join and leave message](https://github.com/teeworlds/teeworlds/blob/0.7.5/src/game/server/gamecontroller.cpp)
  from the game channel at debug level, one per line without timestamp or prefix.
  Include the initial joins and stop at the end of the match. Any departure, slot reuse,
  team change or spectator invalidates this rehearsal. Measure active match time in
  milliseconds in the observation. The check allows two seconds of timing drift.
  The snapshot cannot authenticate account IDs, the attempt, map or build.
- For `freeciv` use the official edition and each nation's player ID as the slot.
  Supply a JSON array containing the decoded [Freeciv 3.2 endgame report and player bodies](https://github.com/freeciv/freeciv/blob/S3_2/common/networking/packets.def#L447-L461).
  Include every nation the report covers, even eliminated allies. The [server sorts players by points](https://github.com/freeciv/freeciv/blob/S3_2/server/report.c#L1743-L1764).
  Use each player's winner flag to identify the winning teams. Split teams and inconclusive results need separate review.
- For `star-wars-jedi-knight-ii` use the official or `jk2mv` edition and red/blue teams.
  In an isolated test room with [client information logging](https://github.com/mvdevs/mvsdk/blob/master/code/game/g_client.c#L1297-L1314)
  enabled, capture the continuous timestamped server segment from `InitGame` through
  the [last score row](https://github.com/mvdevs/mvsdk/blob/master/code/game/g_main.c#L1714-L1751).
  This covers fixed human slots in team deathmatch and capture the flag. Player names cannot establish identity.
- For `quake-iii-arena` use `official` with an unmodified `baseq3` server. Record one full
  timestamped map from `InitGame` through the final [team and player scores](https://github.com/id-Software/Quake-III-Arena/blob/master/code/game/g_main.c#L1046-L1084).
  Select team deathmatch (3) or capture the flag (4). Track each human's client slot from connect
  to the end. The server prints at most 32 score rows, so use at most 32 players. Discard rounds
  with spectators, bots, swaps or reconnects. CPMA and other mods need independent checks.

These checks have passed synthetic fixtures only. They compare operator-supplied inputs and
cannot authenticate a recording, prove account ownership, detect a copied result across attempts
or award credit. Production collection and completed match verification remain open.

### Online guest results

Use `onlinePackageOnly` to limit an unsupported assessment to a specific URL and the online route alone. A new edition, transport, URL or reader reopens the check. Revisit the finding when the site changes at the same URL. An N/A entry counts toward coverage and never grants campaign credit.

A hidden, official default browser entry that opens the exact same page uses the base review. A different destination or any public or unlisted edition needs a separate review.

For a store game with multiple modes, record the reviewed lobby instructions in `externalPartySteps` alongside `onlinePackageOnly`. A changed prompt, a new platform override or a change to the official party route reopens the check. For example, Fishing Planet requires a separate competition entry before an angler can earn a placement. A friends room provides no competition result.

### Shared-screen results

For a reviewed shared-screen release, `sharedScreenOnly` records the exact
install URL. The assessment applies only when shared screen is the sole
route and there is no separate active edition. A changed package URL,
network route, extra edition or trusted result takes precedence. Revisit
the review when a store updates a game in place.

[Steam Remote Play](https://partner.steamgames.com/doc/api/ISteamRemotePlay)
identifies streaming sessions. [Steam leaderboards](https://partner.steamgames.com/doc/api/ISteamUserStats)
record individual scores. Neither establishes which local controller
belonged to each player at a specific finish. An unsupported assessment
covers automated campaign scoring only. It leaves couch play available.

## What to collect

1. Reserve the exact map or world, edition, build, start window and attempt. Bind PlayBound members to stable provider or host accounts and sides before play. Capture bots and spectators separately. Disconnects and reused server slots must preserve that binding or invalidate the result.
2. Record a unique match ID, start and end, participant roster, and authoritative objective. Require both ticket totals for territory, full placement for racing, a world identifier and before/after values for progress, and the expected mission objective for co-op. Use the winning side or explicit draw for strategy and team play.
3. Test an incomplete recording, an unrelated match, a repeated attempt and a changed build. Check the stored standings after a retry. Verify that stale inventory and old results cannot qualify the new build.

## Readers

- **Hosted pilots** use the dedicated room runner. ET Legacy reads a closed objective scoreboard. OpenRA reads a completed Red Alert duel with two linked profiles. Test starts and bot fixtures do not establish live proof.
- **Hosted co-op** uses the same party runner. Mindustry and Factorio have three independent stages. All two to six signed-in players must ready up before a room starts. [Stage definitions](../game-host/campaignCoop.json) are shared by the server and website.
  - Mindustry 160.9 uses Fork, Maze and Fortress. Each player enters their own private `/pb` code in the game. The wave timer starts once every seat is claimed. A surviving core after the target wave clears earns the chapter. A lost core with the whole crew present records a missed objective.
  - Factorio 2.1.28 uses a fresh freeplay scenario each time. Players give their Factorio usernames at ready-up. The server uses a whitelist and Factorio account verification. It checks [item production](https://lua-api.factorio.com/latest/classes/LuaForce.html) for the player force and writes the result only for the complete crew. No existing subscriber save is reused.
- **Hosted duels** run three one-on-one matches in OpenArena, Xonotic, Unvanquished, Warzone 2100, Luanti, OpenHV, SuperTuxKart or 0 A.D. [duelStories.mjs](../public/library-owned/duelStories.mjs) holds the cards and orders, and [campaignDuels.json](../game-host/campaignDuels.json) holds the exact build and maps. The launcher gives each player a private seat ticket. OpenArena reads it from the player's own info and removes anyone without one. Xonotic hears it as the match starts. Unvanquished reads it like OpenArena, restarts the map once both players have picked a side, and the side left standing wins. Warzone 2100 asks the agent before it lets anyone in. The launcher makes the player's key from the ticket, so only the two seats are approved, and the server's closing report names the winner. Luanti signs each player in with a name and password made from the ticket. [campaign-luanti.lua](../game-host/campaign-luanti.lua) runs the race on the server and counts what each player brings to their own depot. OpenHV has no ticket. It checks OpenRA forum profiles and saves a recording, the same way Red Alert does. SuperTuxKart never logs a winner, so [campaignRace.js](../game-host/campaignRace.js) stands between the players and the race server. It lets in the two seats by name and notes the finish times as they pass. The launcher puts that name in a settings folder made for the match. 0 A.D. runs release 28 from its own folder, `games/0ad-campaign`, because ordinary rooms still run Alpha 26. [campaign0adPackage.py](../game-host/campaign0adPackage.py) makes that folder from the official download. A server-only mod seats the two names and prints the winner. Only one 0 A.D. room can be open at a time. The agent reads the server's closing scoreboard, so a tie, a missing seat or an unknown player leaves the match open. To add a game, add an entry to both files, a score reader in campaignDuels.js, a banner, a floor plan and a recap.
- **Server logs** cover OpenArena, Counter-Strike Source, Team Fortress 2 and Xonotic. Supply one closed result segment and the server's connection-to-account mapping. For [Xonotic](https://github.com/xonotic/xonotic/wiki/Event-logging), capture the final CTF or TDM event block from `:scores:` to `:end`, with side IDs 5 and 14. Score snapshots cannot qualify.
- **Provider records** cover [OpenDota](https://docs.opendota.com/), [League](https://developer.riotgames.com/docs/lol) and [VALORANT](https://developer.riotgames.com/docs/valorant). Keep approved provider keys on the server in RIOT_LOL_API_KEY or RIOT_VAL_API_KEY. Red Eclipse takes a completed match history record from the server. Never infer player identity from a display name.
- **Normalized exports** are required for Battlefield 1942, LibreCorsa, RVGL online, Minecraft Java and Wesnoth. [campaignFormats.ts](../src/lib/events/campaignFormats.ts) describes the expected data. These templates still need game-specific collection.

The general [series service](../src/lib/events/campaignSeries.server.ts) can test the three-stage templates in the [series registry](../src/lib/events/campaignFormats.ts). A custom callback can evaluate recordings but cannot grant verification. The party flow uses dedicated room reports for Mindustry and Factorio and a separate Riot reader for VALORANT. Confirm each game’s build, edition and template against the stored results. A successful server boot is a smoke test only.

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

### Review the three queued campaigns

In Campaign verification, expand the preview in a game's row to read the chapters. These campaigns remain in technical review. Their stories and readers work offline. Public starts require trusted collectors and live validation. A supplied capture can never grant verification.

#### Use original files

From the platform directory, copy the example into a private directory, remove `record`, and enter the independently witnessed build, map, human seats, account IDs, match and reservation window. Use the actual start and end in milliseconds. Do not derive the reservation or players from the replay. Each Dune player must supply their own file. The reader checks the files against the same reservation and rejects duplicates.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$TRACKER_FILE"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$ATREIDES_REPORT" "$ORDOS_REPORT" "$OBSERVATION_JSON"
```

#### Record a private Emergency Frequency test

Use an isolated test copy of NMRiH 1.1.5.0 with its own SourceMod data directory. Keep production masters and shared add-ons unchanged. Compile [the recorder](../game-host/tools/campaign-rescue.sp) with the [SourceMod 1.12 compiler](https://www.sourcemod.net/downloads.php) and its include directory. Put the resulting SMX only in the test room's SourceMod plugins directory.

Use a fresh 32-character lowercase hex value for both `attempt` and `match`. Give two to eight players their distinct SteamID64 strings, one shared side and team, and the extraction goal. Use a stock objective map such as `nmo_broadway`. Keep the private data directory accessible only to the operator and that test room.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --prepare-rescue "$ROOM_DATA"
# Start the private room, gather the whole party, then play one objective round.
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$ROOM_DATA/pb_rescue_$ATTEMPT.json"
```

The first round that starts with all reserved humans alive binds their Steam accounts to client slots and connection serials. A disconnect, replacement, restart, map change or contradictory pickup invalidates that attempt. Complete an evacuation and separately let the pickup expire in a fresh room. Compare each summary with the actual survivors. The order and recording contain private Steam IDs. Keep them out of source control and remove them after review. Compiling the plugin or passing simulated events through it cannot establish a live result.

#### Review world snapshots, replays and server logs

Use the same private reservation format and independently recorded times. Run only the command for the game being tested.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$BEFORE_WORLD" "$AFTER_WORLD"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$META_JSON" "$REPLAY_INDEX_JSON" "$OBSERVATION_JSON"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$EXIT_BLOCK" "$SLOTS_JSON"
```

- **Minecraft Java** uses two separate copies of the same world folder. Both folder names must match `goal.world`. Each reserved UUID needs an `advancements/<uuid>.json` in both copies. Make sure the game has written those files before starting. The reader checks the data version and selects only `goal.objective`. A missing player file cannot establish a baseline.
- **Dune 2000 and Open Annihilation** both need an independent account and side assignment recorded before play. Use the same attempt, build and map as the reservation, and record the observed seats in a separate file. An example `observation.json` follows.

```json
{
  "attempt": "round-1",
  "map": "arena",
  "build": "example-build",
  "players": [{"side":"1","account":"alice"},{"side":"2","account":"bob"}]
}
```

- **Open Annihilation** uses the host's `meta.json` and timeline index from the same finished replay. Use its recording hash as the match ID and the two player numbers as sides. Compare the winner with the commander loss on the replay.
- **Jedi Academy** uses the final contiguous Exit block and a separate JSON object mapping client slot numbers to the GUIDs observed at connection time. Do not reconstruct the mapping from the final scoreboard. Discard the test if a slot changes hands.

#### Review a JSON capture

Start with the example above and use the official edition. Replace the entire record with `{"kind":"capture","body":{...}}`. The body must contain the reservation's `attempt`, `match`, `map`, `build`, the recorded `started` and `ended` in Unix milliseconds, and the fields below. The outer roster must contain only the reserved human accounts. Keep private files local. The review file limit is 25 MiB.

| Game | Capture fields and binding |
| --- | --- |
| Project Reality | Use `source: "tracker"` and a base64-encoded zlib .PRdemo in `demo`. Name the exact layer, for example `black_gold:gpm_cq:64`. Use Tracker hashes as accounts and sides `1` and `2`. Only the two factions' reserved players count. Require the recorded start second and a terminal RoundEnd. The recording does not establish the PlayBound game build or the server reservation. |
| Dune 2000 | Use `source: "cncnet"` and two base64-encoded stats.dmp files in `reports`. Collect one from each player before the next game starts. Reserve two distinct CnCNet account names on opposing sides and include the pre-game `observation` object described above. Compare reporter identity, both players, tick count, spectators, disconnects, defeat and reciprocal surrender. Check the map and game ID when present. Without an independent session witness these files cannot prove which private party played the match. |
| No More Room in Hell | Use `source: "nmrih"` with 2–8 players on one side and an `nmo_` map. Set the outer `goal` to `{"objective":"extract"}`. Supply `connections` as an array of `{player_id,account}` from a stable server-side Steam binding. Supply ordered `events` containing only `{name:"nmrih_round_begin"}`, `{name:"extraction_begin"}`, zero or more `{name:"player_extracted",player_id:7}`, then `extraction_complete` after a rescue or `extraction_expire` without one. A missing or conflicting terminal event leaves the chapter pending. |
| Minecraft Java | Choose edition `java`, a single team and three objectives on the same `world`. Set `objective` to `minecraft:story/mine_stone`, `minecraft:story/smelt_iron` and `minecraft:story/mine_diamond` in order. Put the initial number of players with each advancement in `baseline` and the full human roster count in `target`. Use `source: "java-advancements"`, the same world and objective, and one entry per bound UUID in `snapshots`. Each entry has `uuid`, `before` and `after`. Copy only that objective’s `{done,criteria}` from each server save. Use null when absent. Wait at least a second after the baseline before play. Do not use Bedrock achievements or copy entire player histories. |
| Total Annihilation — Open Annihilation | Choose edition `open-annihilation` and use the host’s [replay index](https://github.com/open-annihilation/open-annihilation/blob/v0.9.13/docs/replays.md). For offline review use the recording SHA-256 as `match`, the exact map and build, and each human player number as `side`. Save a separate `observation.json` before play with `attempt`, `map`, `build` and a `players` array, for example `[{"side":"1","account":"a"},{"side":"2","account":"b"}]`. Use `source: "oa-replay"`, the `observation` object, and `meta` and `index` from the same recording. Only a clean two-player multiplayer finish with one commander lost qualifies. The recording ID is available after the match. A live service must also bind it to the pre-game reservation. |

For Jedi Academy choose the base game, `record.kind: "log"` and a private OpenJK team round. Use the contiguous [LogExit](https://github.com/JACoders/OpenJK/blob/master/codemp/game/g_main.c) block from Exit through the final player, without connection logs. Map slots to reserved GUIDs in `connections`, with `red` and `blue` sides. Do not infer identity from names. The log caps scores at 32 clients. Keep the server under that limit and use a separate account binding before any live credit.

### Review The Last Frequency

Use an isolated vanilla DayZ server on UTC with `-adminlog` and `adminLogPlayerList = 1`. The private DayZ staging recipe already sets both. Follow [Bohemia’s server log format](https://community.bohemia.net/wiki/DayZ%3AAdministration_Logs). Reserve the exact build, map `dayzOffline.chernarusplus` and edition `official`. Use one squad of 2–12 humans for this test. Bind each account to its DayZ identity before the start. Never use display names. Keep the roster, chat and raw coordinates private.

For each objective capture the complete interval from the first `##### PlayerList log` line through the last list’s closing `#####`. Save that interval as a separate `.ADM` file. Keep all intervening events, including deaths and reconnects. Supply the first and last sample times in Unix milliseconds from an independent witness. The reader checks the time of day against those times. A log segment alone cannot prove the date, host or build.

| Chapter | `goal.objective` | Consecutive five-minute samples | To finish |
| --- | --- | --- | --- |
| Radio check | `stay-alive` | 2 | All survivors stay alive and connected. |
| Out of range | `move-out` | 3 | Each survivor finishes at least 500 metres from their own start. |
| Room in the truck | `regroup` | 4 | Meet the distance requirement and finish within 50 metres of every teammate. |

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$SEGMENT_ADM"
```

A missed distance target returns an unmet objective. Missing players, a death, reconnect, teleport, unknown log event or interrupted sample invalidates the attempt. Review the unedited log and repeat on a fresh reservation. Live activation still requires a witnessed run and account verification.

### Check SWAT 4 occupancy separately

For a licensed original 1.1 server running in a private test environment, pass the actual game port, query port, configured slots, independently known connected player count and exact mode. For example, an empty VIP Escort room could use the following check.

```sh
node game-host/tools/swat-private-smoke.mjs 10480 10481 16 0 "VIP Escort"
```

Repeat with a player connected and test each supported mode separately. The checker queries loopback twice and requires the same map both times. It cannot authorize hosting or confirm a campaign result. Keep the game offline for customers until the licensed files and isolated startup are verified.

### Review Three Wide and The Spare Key

These collectors are for isolated, private tests. The checker does not grant credit. Use the base edition `official` and a fresh 32-character, lowercase hexadecimal ID as both `attempt` and `match`. Use a new private room directory every time. Keep account bindings and order files off public download paths.

**SRB2Kart 1.6** uses the [race recorder](../game-host/tools/campaign-kart.lua). Start the dedicated server with a fresh `-home`, `+advertise 0` and the Lua script supplied with `-file`. Wait in a different map until 2–16 drivers have joined. Record their slots against independently verified account strings. Each driver needs their own team and side. Put the order under the server's `luafiles` directory, then load the designated race map, for example `MAP01`. On Windows the directory is under `srb2kart` inside the chosen home. On Linux look under `.srb2kart`.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --prepare-kart "$LUAFILES"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$LUAFILES/pb-kart-result.txt" "$SLOTS_JSON"
```

Read the closed result after the race. The recorder uses [the game's race clock](https://github.com/STJr/Kart-Public/blob/v1.6/src/y_inter.c). A tie, timeout, roster change or reset leaves the race pending. A second intermission tick cannot settle a race twice. Retain the slot map separately. Local time-trial replays have no server seat binding.

**GoldenEye: Source 5.0.6** uses [the team recorder](../game-host/tools/campaign-goldeneye.sp). Compile with SourceMod 1.12 and SDKTools includes. Use an isolated test server that can validate Steam accounts, with stock DeathMatch, teams on, bots disabled and a fresh map. Prepare the order before loading the recorder. Use two balanced teams of authenticated SteamID64 accounts with server sides `2` and `3`. Confirm these against the live teams before crediting any result. A LAN-only server may return pending IDs.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --prepare-goldeneye "$ROOM_DATA"
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$ROOM_DATA/pb_ge_$ATTEMPT.json"
```

The installed `gesource/resource/modevents.res` exposes the winning score only. Count one win per round. The map goes to the team with more round wins. A level total is a draw. The reader needs consecutive rounds starting at one, with a declared winner in each and `isfinal` on the last. Verify those assumptions on an isolated server. A player change or interrupted map invalidates the recording.

### Review private CTF and co-op reports

Choose edition `official`. Capture the server clock window and an independent JSON object mapping player slot numbers to reserved account strings. Names cannot establish who played. Keep the raw reports private, especially SWAT reports containing IP addresses and service identifiers. The checker only prints a summary.

```sh
node node_modules/tsx/dist/cli.mjs scripts/check-campaign-result.ts "$RESERVATION" --capture "$START_MS" "$END_MS" "$REPORT" "$SLOTS_JSON"
```

- **Unreal Tournament** uses build `469`, stock CTF and sides `0` and `1`. Use the complete local [ngLog](https://github.com/Slipyx/UT99/blob/master/Engine/StatLog.uc) file for one map, for example `CTF-Face`. Record the header's exact `Absolute_Time` as the match ID at startup. Linux UTF-32LE and UTF-8 logs are accepted. The [capture event](https://github.com/Slipyx/UT99/blob/master/Botpack/CTFGame.uc) identifies the stolen flag. The captor earns the point. Bots, roster changes, draws and administrator map changes cannot advance a chapter.
- **SWAT 4 Gold** uses the original game on build `1.1`. Save the [Julia form body](https://github.com/sergeii/swat4stats/blob/master/apps/tracker/schema.py) for a single co-op round. Bind the tag in field 0 to a unique match, use the full map name and place all human officers on one side. Stop if the tag is reused. Set `goal.objective` to `mission` for the first two mission wins. Use `rescue-civilians` for the third win, which also requires completed objective 26. The expansion and Elite Force need separate checks.

Protocol references include [prdemos](https://github.com/bonvious/prdemos), [Dune spawner](https://github.com/CnCNet/d2k-patches/blob/HEAD/src/spawner/stats-func.c), [Dune scoring](https://github.com/CnCNet/cncnet-ladder-api/blob/HEAD/cncnet-api/app/Http/Services/DuneGameService.php) and [Source extraction events](https://wiki.alliedmods.net/No_More_Room_in_Hell_Events).

### Check a Hypersomnia tournament final

Use a private, two-team tournament with a single map and rosters by account.
Record the server's public key from `--print-server-key` before play. Put its
64 hex digits in `serverPublicKey` in the reservation. Set `game` to
`hypersomnia`, `edition` to `official` and both `attempt` and `match` to the
same unique tournament name. Use the normal linked roster and time window.

Save the [original response body](https://github.com/TeamHypersomnia/Hypersomnia/blob/master/README_SERVER.md#the-results-as-json)
byte for byte. Save the hex value of `X-Hypersomnia-Signature` separately.
Keep the reservation and both files private. The response's own key cannot
establish the identity of the reserved server.

```sh
npx tsx scripts/check-campaign-result.ts "$RESERVATION" --capture "$RAW_JSON" "$SIGNATURE_FILE"
```

The offline check verifies the signature, accounts, map, final result and
report time. It rejects walkovers, byes and ties. The signed `now` field is
the time of the report. The exact match interval and server build still need
independent evidence. This command stores nothing and awards no credit.

### Check PlanetSide 2 facility captures

Use the official edition. Set the reservation map to the zone ID, `goal.world`
to the world ID and `goal.objective` to the facility ID. For each of 2–12
players use a linked character ID as the account, the same squad as the team
and the capturing faction ID as the side. Keep IDs as strings. Use Unix
milliseconds for the reservation window.

From an authorized [Census stream](https://census.daybreakgames.com/), save
a JSON array containing one `FacilityControl` payload and one
`PlayerFacilityCapture` payload per booked character. Use the original
payload objects with timestamps in seconds. Exclude unrelated players.
Keep the files private.

```sh
npx tsx scripts/check-campaign-result.ts "$RESERVATION" --capture "$EVENTS"
```

Only a change of control in the same second matches. Events that arrive with
different timestamps need further review. A public capture can appear in
multiple exports. The checker cannot prove exclusive ownership of an attempt,
server build or a full match. It never stores results or issues rewards.

### Observe a private OpenSpades or OpenRCT2 game

These optional tools report aggregate observations in the private server
console. Keep them out of public rooms. Neither tool links accounts or
submits campaign results.

- **OpenSpades** — On the existing private loopback staging runner only, set
  `PLAYBOUND_OPENSPADES_CTF_REVIEW=1` alongside `PLAYBOUND_OPENSPADES_STAGING=1`.
  Start a new CTF test with a positive capture limit. Check for one
  `PB_CTF_REVIEW` line when a team reaches the limit. Scores and seats are in
  team order, starting with team 1. The observer checks stable connections
  from the first capture onward. Try a team change and a manual reset, which
  should each suppress the result. Remove the review flag after testing.
  Run `python3 -B -m unittest test_pb_ctf_review` in `game-host` with the
  staging Piqueserver 1.4.2 wheel installed.
- **RollerCoaster Tycoon, OpenRCT2 edition** — For one isolated test, put
  [the review script](../game-host/openrct2-review.js) in the private host's
  plugin directory. Use a scripting-enabled build with API 114 or later.
  Start an unfinished scenario and connect at least two guests. Look for
  `PB_PARK_REVIEW` once on completion or failure. A saved win, guest change
  or map switch should produce no line. The count includes connected guests
  regardless of whether they helped build the park. Remove the script when
  done. A live park run is still required.

## Check anonymous observer output

From `platform`, save the observer lines from **one complete test** in a private UTF-8
file called `observation.txt`. Keep the `PB_…_REVIEW` prefixes, in order, without
timestamps added by the console. Leave out chat, player details and unrelated
console messages. Never splice sessions or remove a discard event.

```sh
node --import tsx scripts/check-campaign-observation.ts openspades official observation.txt
node --import tsx scripts/check-campaign-observation.ts rollercoaster-tycoon openrct2 observation.txt
node --import tsx scripts/check-campaign-observation.ts alien-swarm alien-swarm-reactive-drop observation.txt
node --import tsx scripts/check-campaign-observation.ts fistful-of-frags official observation.txt
```

Choose the command for the exact test build. Compare a park completion with
a failure, or a CTF win with the capture limit. For SourceMod, include the
begin line, every round and the end event. A mission failure is a valid observation.
Fistful of Frags reports each round separately. Check the final scoreboard yourself.
The command checks the format locally and cannot verify accounts or the origin of
the recording. It never stores results, grants credit or changes campaign status.

### Earth 2140 Trilogy · OpenE2140

Use the **server** recording from one private skirmish on a fixed map.
Keep the replay outside the repository. Pass the unedited file (up to 64 MiB).

```sh
node --import tsx scripts/check-campaign-observation.ts earth-2140-trilogy opene2140 match.orarep
```

The [server](https://github.com/OpenE2140/OpenRA/blob/opene2140-engine-20261029/OpenRA.Game/Server/Server.cs)
records individual losses before marking the remaining side as winners.
Compare a surrender with a normally completed game. The summary counts each
human outcome separately. Team zero players each form their own side.
This checks the v1 metadata footer only. It cannot prove who controlled a
slot, validate the sequence of orders or determine why a player lost.
Keep the independent room roster, map and build for that comparison.

## Private round log checks

Run these from `platform` with the reservation JSON described above. Each
check needs exactly two teams and a distinct account for each human seat.
Keep the logs and roster files private. Neither reader can authenticate the
build, map, match attempt or finish time. The commands print a summary and
never store a result or award credit.

### Battlefield 1943 Reborn

Use game `battlefield-1943`, edition `reborn` and build `0.4.8.14`.
Record each player’s ID, account, team and display name independently before play.
Keep a private JSON array such as `[{"id":"a","account":"uid1","team":"red","name":"Pilot One"},{"id":"b","account":"uid2","team":"blue","name":"Pilot Two"}]`.
A name-only mapping cannot detect an account substitution.
Extract one round’s player results in order, followed by its rotation line.
Keep the original messages intact. For example,

```text
BF server stats: round over, Pilot One won
BF server stats: round over, Pilot Two lost
BF rotation: the round is over; Iwo Jima in 15 s
```

```sh
npx tsx scripts/check-campaign-result.ts "$RESERVATION" --capture "$ROUND" "$NAMES"
```

Compare the reported winning team with the server’s final ticket totals.
The rotation line names the next map. The [stats writer](https://github.com/TekRantGaming/Battlefield-1943-Reborn/blob/v0.4.8.14/bf/src/server_stats.cpp#L510-L520)
omits bots and identifies humans by name. Even a perfect match leaves
account ownership and bot participation unverified.

### F.E.A.R. Combat Evolved

Use game `f-e-a-r-platinum` and edition `fear-evo-combat-evolved`. Put the
logged UID in each seat’s `account` and the numeric team string in `side`.
Extract one timestamped `Results for Map` block. Include each `Team: Team N`
heading, then every player’s UID line and six fields in order (Score, Kills,
Deaths, Suicides, Team Kills, Objective). Keep the same bracketed timestamp
on every line. This is a conservative subset of the
[documented log format](https://metacpan.org/pod/Games%3A%3AFEAR%3A%3ALog).

```sh
npx tsx scripts/check-campaign-result.ts "$RESERVATION" --capture "$SCOREBOARD"
```

Compare the team totals with the mode’s declared result. Capture a draw and
an interrupted map too. The command reports no winner.

## Private SourceMod observations

Compile [the observer](../game-host/pb_source_review.sp) with SourceMod 1.12.
Set `SM_SCRIPTING` to its scripting directory and run from `platform`.

```sh
"$SM_SCRIPTING/spcomp64" -i "$SM_SCRIPTING/include" -o /tmp/pb_source_review.smx game-host/pb_source_review.sp
```

On an isolated dedicated test server already running SourceMod, place the
compiled plugin in `addons/sourcemod/plugins` before startup. Use at least
two authorized human clients with no spectator or bot connections. Run
`pb_review_begin` from the server console and confirm a
`PB_SOURCE_REVIEW begin` line. Use `pb_review_cancel` to discard a trial.
A connection change or a map change discards an active observation.

- **Reactive Drop** — Start on Jacob’s Rest while each player controls a
  marine. Compare a success, a failure and a restart. The first two should
  report the matching mission event and map. A restart should discard.
- **Fistful of Frags** — Start after warmup with two teams. Compare the raw
  scores and winner fields for every round to the scoreboard. Check for a
  separate `game_end` line. A team change should discard the observation.

Remove the plugin after testing. These observations contain no account
bindings and cannot establish eligibility for campaign rewards.

## Hawakening pilot history

Use game `hawken-hawkening` and edition `official`. Set `match` to the
provider’s 32-character hexadecimal game ID and `map` to the exact map ID.
Use the pilot GUID for each roster account, a side string of `0` or `1`,
and a distinct team name for each side. Set `goal.objective` to `siege`,
`tdm` or `missile-assault`. Keep the reservation and captured history private.

```sh
npx tsx scripts/check-campaign-result.ts "$RESERVATION" --lookup
npx tsx scripts/check-campaign-result.ts "$RESERVATION" --capture "$HISTORY"
```

The lookup reads the first roster member’s latest 20 matches. For older
results use a single provider history page with its original `items` array.
The reader requires one exact match, a matching roster and a provider
creation timestamp within the supplied window. Deathmatch, bot modes,
missing winners and roster substitutions are rejected. A zero winning team
is valid. A pilot’s position on the leaderboard cannot establish a win.

The output is a private comparison. The provider record cannot establish
account ownership, the client build, exact finish time or which reserved
attempt produced the result. Keep campaign credit disabled.
