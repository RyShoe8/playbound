# PlayBound redesign release checklist

## Which build to use

The private Windows installer has a separate app identity and uses `playbound-preview://`. It does not update the public launcher. Keep it out of every public feed. It uses the configured API, so an unchanged public backend will not expose new campaign rooms.

| Target | Set at build time | Leave unset |
| --- | --- | --- |
| Private website | `NEXT_PUBLIC_PLAYBOUND_PREVIEW=1` | `NEXT_PUBLIC_PLAYBOUND_REDESIGN` |
| Release website | Enabled by default. Set `NEXT_PUBLIC_PLAYBOUND_REDESIGN=0` to roll back | `NEXT_PUBLIC_PLAYBOUND_PREVIEW` |
| Private launcher | Run `npm run dist:preview` from launcher | Public upload jobs |
| Release launcher | Enabled by default. Set `PLAYBOUND_REDESIGN=0` to roll back when packaging | `PLAYBOUND_PREVIEW`, smoke fixtures |

The website defaults to all five areas. To limit a rollout set `NEXT_PUBLIC_PREVIEW_AREAS` to a comma-separated subset of `navigation,catalog,library,party,hosting`. Rebuild after changing public flags. The release launcher stores its selection in package metadata, keeps the original application ID, and uses `playbound://`. Environment changes on installed machines cannot switch the packaged app to a different channel.

## Service order

1. Preserve the existing device credentials, updater channels, billing configuration and party data. Deploy the compatible party backend before updating the public launcher. Verify that an older client can prepare a session and that a newer client can join the same launch. Leave the existing update feed reachable until after the rollout.
2. Stage the game agent with `campaignRooms.js`, `campaignSquads.json` and `campaign-et.lua` together. Include the dependencies in `install.sh`. Check active rooms before replacing an agent. Run the staging checks separately from live rooms.
3. Enable `PLAYBOUND_CAMPAIGN_ROOMS=1` on the staging agent. Confirm `/health` reports `campaignRooms: true` and both installations are ready. The agent needs `GAME_HOST_PUBLIC_IP` and the normal game port allocation. Use the existing authenticated game-host connection with `GAME_HOST_URL` and `GAME_HOST_SECRET` on the server side. Never set the secret as a public variable.
4. Set `PLAYBOUND_CAMPAIGN_ROOMS=1` on the matching staged website with the party area enabled. Confirm that the authenticated `/api/cron/events` job is scheduled. It must keep running after all clients exit. The admin Game Servers screen shows host and site switches, reader build, and last accepted result separately.
5. Confirm the signed-in device handoff, guest chat and voice entry, subscription limits, and paid-host controls on staging. Use test billing credentials. Check the fulfillment webhook, allotment, reversal, and recovery before taking live orders. Keep Multi Pass separate from dedicated rentals.
6. On the two target clients check chapter one, a disconnect, and the next scheduled chapter. Verify the game, account, final result and recap on phone, website and launcher. Enable production campaign rooms only for an agent and platform that have passed the same checks together.

## Campaign evidence

| Game | Required installation | What the private check actually exercises | Remaining human check |
| --- | --- | --- | --- |
| Wolfenstein ET | ET: Legacy 2.86.2 with Lua, Omni-bot and stock maps | Five loopback servers, six seats each, shortened objective rounds, two bot clients in player roles and four named bots. The host writes the final scoreboard. | Two signed-in players joining with their own seat tickets. Check that late arrivals keep the right side and character name. |
| OpenRA | Red Alert release-20250330 | All five servers bind and log the selected map UID. The installed replay writer creates five sample metadata footers. The test supplies authentication logs. | Two distinct authenticated profiles must finish a duel and close its recording. Check the winner against the players' results. |

The server only awards outcomes the game can report. For OpenRA, player performance is limited to the confirmed outcome and timing. A missing or ambiguous result cannot advance a chapter. The database integration test passes each captured record through the game-host HTTP handler and checks progression after reconnect, cleanup retry, an edited recap and repeated event sweeps in a temporary database.

### Reproduce the isolated checks

Run `node --test campaignRooms.test.js` from `platform/game-host` and `node checkCampaignLua.js` with Lua available. In a Linux staging workspace put the matching agent modules alongside `checkCampaignServers.js`. Use a disposable home ending in `/pb-mission-check-<unique>/runtime`, the unprivileged game service account, loopback-only networking and a read-only game installation. Warm the reviewed Rogly files through the agent first.

- `node checkCampaignServers.js --ra --all` verifies the Red Alert listener and map log.
- `node checkCampaignServers.js --et --all --pair` adds test actors in the disposable match directory only. It prints scoreboard rows without room tokens.
- The project in `tests/openra` uses the installed OpenRA assembly to serialize two fictional players. Pass the five map IDs from `src/lib/events/campaignMissions.ts` in chapter order. The two sets of fixtures are in `tests/mission-results.json`.
- Run the platform test `src/lib/events/campaignHost.integration.test.ts` to exercise persistence. These test events never go to the production database.

## Rollback

Keep the matching agent and event worker running while active missions finish. Check outstanding room shutdown and event completion retries before turning off the campaign switches. Preserve `event_campaigns`, event rows, RSVPs and any unprocessed recordings. Restore the previous web build or narrow the area list. For a launcher rollback publish a higher-version package built with the previous UI and the original release identity. Never repoint existing update metadata at different installer bytes.
