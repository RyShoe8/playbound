# PlayBound Discord bot

Long-lived worker for party voice, event rooms, live party cards, opt-in direct messages, new-game posts, dedicated server support and slash commands. Games and editions have no rooms of their own.

## Deploy (Render)

1. Create a **Background Worker** (or Web Service) pointing at `platform/discord-bot`.
2. Set env: `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `MONGODB_URI`, `SITE_URL`, `BOT_WEBHOOK_SECRET`, `PORT`.
3. Start command: `npm start`

## VPS cutover for reliable party voice

Render's shared outbound IP has received long Discord gateway rate limits. The
VPS can run the same bot as a persistent container behind its existing Traefik
proxy; keep just **one** bot instance logged in to Discord at a time.

1. Create an A record for `bot.playbound.club` pointing to the VPS public IP.
2. On Windows, connect with
   `ssh -i "$env:USERPROFILE\.ssh\playbound_vps" root@147.93.133.235`, then run
   `nano /etc/playbound-discord-bot.env`. Copy `DISCORD_BOT_TOKEN`,
   `DISCORD_GUILD_ID`, `MONGODB_URI`, and `BOT_WEBHOOK_SECRET` from the Render
   Discord bot service's Environment page; add `SITE_URL=https://playbound.club`.
   Put one `NAME=value` entry per line. Save with Ctrl+O, Enter, Ctrl+X and
   keep this file root-only (`chmod 600 /etc/playbound-discord-bot.env`). Do
   not put secret values in shell commands, version control, tickets, or chat.
3. Suspend the Render bot before starting this copy, so one token does not
   create competing Discord gateway sessions. Copy this directory to
   `/opt/playbound-discord-bot` and run
   `docker compose -f compose.vps.yml up -d --build` there. The compose file
   uses the VPS's existing external `netbird_netbird` Docker network and Traefik.
4. Verify `https://bot.playbound.club/health/discord` reports ready and that
   an authenticated party voice provisioning request works. Then change
   Vercel's `DISCORD_BOT_WEBHOOK_URL` to `https://bot.playbound.club`, keeping
   the same `BOT_WEBHOOK_SECRET`.
5. Keep the Render bot suspended. Run
   `docker compose -f compose.vps.yml exec discord-bot node smoke-voice.js`
   to create and then remove a temporary voice room. Test **Launch Voice** from
   a real party as the final player-facing check.

The site and launcher offer the general PlayBound Discord invite if a party
voice room cannot be created. That fallback is explicitly labelled as a
fallback; it is not a substitute for the dedicated party room.

Invite the bot with scopes `bot` **and** `applications.commands`, plus permissions:
Manage Channels, Manage Messages, Manage Roles, Manage Webhooks, Create Instant Invite, Send Messages, Embed Links, Move Members, Create Events, Manage Events.

In the Discord Developer Portal, enable **Message Content Intent** (privileged). Party and event chat in PlayBound reads channel messages.

Example invite URL (replace CLIENT_ID and GUILD_ID):

```
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&permissions=268446720&scope=bot%20applications.commands&guild_id=GUILD_ID
```

If slash-command registration logs `Missing Access`, the bot is missing `applications.commands` — re-invite with that URL.

## Retired game and edition rooms

The bot used to keep a channel for every published game and edition. It no longer
creates any, and party voice stays under **PlayBound Parties**. To remove the old
rooms, use `retire-game-rooms.js`: `plan` lists them, `export` saves their
messages, and `delete` removes only the rooms in the saved file. The room behind the public
invite is kept as `#welcome`; never delete that one, or the invite dies.

## Dedicated server support

`POST /hosting-support` (with the same bearer secret) idempotently creates
`#dedicated-server-support` and returns a permanent invite for that channel.
The hosting page and My Servers support panel link through
`/api/hosting/support/discord` to send visitors into the room. This requires
the existing `DISCORD_BOT_WEBHOOK_URL` and `BOT_WEBHOOK_SECRET` on Vercel and
the bot's Manage Channels/Create Instant Invite permissions.

## New catalog game in #new-games

When a game is **created already published** or **first published** on production (`VERCEL_ENV=production`), the Next app POSTs `/announce-game` to this worker. The bot posts **one embed** in the server’s `#new-games` (or `#general` if that room does not exist): hero image, `thatOneThing`, and the title linked to the game page — no extra content links.

New publications are queued in the game document before delivery. The site retries pending announcements every 15 minutes; the bot records delivery against that exact publication so a timed-out HTTP response cannot produce a second post. For an older publication that missed its post, use **Send missed Discord announcement** in that game's admin editor. Already delivered queued publications are not reposted.

Optional env: `DISCORD_GENERAL_CHANNEL_ID` to pin the exact channel.

The post includes title, description, game page URL, and a screenshot (or cover) embed image.

## Rooms

`setup-server.js` makes `#find-players`, `#new-games`, `#help` and the Lounge once. Without
arguments it only reports, including any permission the bot lacks; `apply` does it. The bot
never recreates them, so a room someone deletes stays deleted.

## Live cards and calendar

Every minute the bot asks the site (`GET /api/discord/sync`) what to show and changes only the
cards and events that need updating. In `#find-players`, each open public party has an anonymous
card. The shared Looking to Party card shows up to eight PlayBound usernames and counts
everyone else. Usernames show unless the player turns off “Show my name in Discord” under Friends → Privacy.
Each public tournament or campaign has a Discord scheduled event. If the site does not
answer, Discord is left as it is.

## Direct messages

Off until someone turns on **Message me on Discord** in their profile. The bot forwards the
notification types listed in `pings.js`, each at most once.

## /play

Registered globally for servers and for personal installs, so it works in any server, group
chat or direct message. It posts a button to `/play/<code>` on the site; the first person
opens the party and the rest join it. The link to add it to an account is
`https://discord.com/oauth2/authorize?client_id=CLIENT_ID&integration_type=1&scope=applications.commands`.

## Events

- **Event Rooms category**: temporary voice and text rooms for campaigns and tournaments.
- **#events channel**: event cards from `POST /events/announce` and when an event's rooms open.
- Optional env: `DISCORD_EVENTS_CHANNEL_ID` to pin the exact events channel.
