# PlayBound game-host

Long-lived agent on the public VPS. When someone creates a party for a
listen-server game (OpenRA, OpenTTD, …), the site asks this agent to start a
dedicated process. Everyone connects **outbound** to `IP:port`.

## One-time setup (Ubuntu 24.04)

SSH in as root, clone the repo (or copy this folder), then:

```bash
cd /path/to/Site/platform/game-host
sudo bash install.sh
# optional heavier titles:
# sudo bash install.sh --with-heavy
```

The script installs apt dedicated servers, OpenRA + Mindustry binaries,
opens `ufw` ports, and starts `playbound-game-host`.

You can set the secret yourself (same string as Vercel) so you never have to
read it back off the box:

```bash
sudo GAME_HOST_SECRET='your-long-random-string' bash install.sh
```

Contabo’s customer panel has a **browser console / VNC** if you cannot SSH
from your PC. Paste the install there once.

Git push to Vercel cannot SSH into the VPS or replace apt/systemd. After the
agent on the box includes `ensureGame.js` (one `install.sh` + restart), each
**production build** runs `npm run sync:game-host`, which calls
`POST /ensure-missing` so downloadable dedicated binaries (ET: Legacy
`etlded`, …) install without another SSH. A daily cron
(`/api/cron/game-host-ensure`) is the backup. Apt packages and firewall rules
still need `install.sh`.

## Vercel env (Production)

Copy from `/etc/playbound-game-host.env` on the box:

| Key | Value |
|-----|--------|
| `GAME_HOST_URL` | `http://YOUR_VPS_IP:8741` |
| `GAME_HOST_SECRET` | same as `GAME_HOST_SECRET` on the VPS |
| `GAME_HOST_PUBLIC_IP` | the VPS public IPv4 |

No trailing slash on the URL. HTTP is fine; the shared secret is the gate.

## Contabo panel

If Contabo shows a network firewall, allow:

- `22/tcp` SSH
- `8741/tcp` agent
- `3478/udp` and `3478/tcp` coturn STUN/TURN
- `49152:50152/udp` coturn TURN relay fallback range
- UDP/TCP ranges printed at the end of `install.sh` (OpenRA 1234–1250/tcp, OpenArena 27960–27980/udp, ET 27950–27959/udp, …)

## Battlefield 1942 Anthology

The VPS recipe runs DICE's Linux dedicated server with separate settings per
room. `install.sh` downloads the pinned server archive and opens UDP
14567–14586. For a targeted install without repeating the full VPS bootstrap,
run `sudo bash tools/install-battlefield-1942.sh`, then update the agent files
and restart `playbound-game-host`. The installer leaves an existing game tree
untouched. The admin spawn test verifies startup; a client join is still needed
before enrolling it in Community Hosting.

## Wolfenstein: Enemy Territory

Preferred path once the agent supports ensure:

1. Deploy site code that includes `ensureGame.js` + `/ensure-missing`.
2. On the VPS **once**: copy the updated agent (`install.sh` or manual `cp` of
   `index.js` / `recipes.js` / `ensureGame.js`) and
   `sudo systemctl restart playbound-game-host`.
3. Next production Vercel build (or `POST /api/cron/game-host-ensure`) downloads
   `etlded` + `etmain` if missing. Confirm
   `curl …/health` shows `wolfenstein-enemy-territory: true`.

First party Join Game can also trigger ensure if the binary is still missing
(room create waits up to ~5 minutes).

`install.sh` still installs ET the same way for a full bootstrap. Override URLs
if a new release bumps the download file ids:

```bash
sudo ET_LEGACY_LINUX_URL='https://www.etlegacy.com/download/file/728' \
     bash install.sh
```

## Check

```bash
curl http://YOUR_VPS_IP:8741/health
sudo systemctl status playbound-game-host
sudo journalctl -u playbound-game-host -f
```

`health.games` lists which dedicated binaries the agent found. A `false` game
will fail party provision until you install it. Freedoom uses `zandronum-server`
or `chocolate-server` — `install.sh` and `ensureGame.js` install Zandronum 3.2
dedicated server and Freedoom Phase 1+2 IWADs.

### Startup verification

On a Rogly-backed node, check `gameStatus[slug].ready`. The agent restores a
cold package when an operator selects **Test**. A cold server can be ready
even when `installed` is false. Compare the successful `lastSpawnTest` revision
with the current package revision. Wait for a queued installation update to
finish before retesting. Leave occupied rooms running.

A passing test confirms startup and cleanup for that revision. It does not
measure performance at the player limit. Check the following when diagnosing
isolated starts.

- **ARK Survival Evolved**, **Rust** and **Palworld** launch read-only binaries
  under `/runtime`. Their Steam sockets use the same per-room isolation as
  Valheim. The temporary configuration and saved worlds stay separate. Never grant execution to the temporary directory.
- **Arma 3** uses the private Unix runtime and its pinned `portable-arma-3`
  receipt. When updating the master, update the archive pins together in
  `tools/provision-rogly-master.py` and `provisionPrivateMaster.js`. Keep the
  shared package read-only. The server needs the 64-bit Steam library and
  a private BattlEye working directory. Check the query port one above the
  game port. The waiting lobby can report app ID zero with folder `Arma3`.
  Test mission entry separately from lobby startup.
- **Project Zomboid** probes both UDP listeners during startup. Its room UID
  needs the exact pair assigned by `network/room-ports.json`. Deploy
  `customer-host-network.py` before `customer-runtime.py` for this change.
- **Reactive Drop** and **Unfortunate Spacemen** reserve virtual address space
  for Wine. The room's memory limit still applies to actual RAM use.

- **Unfortunate Spacemen** uses an operator Steam game server login token for
  its disposable test only. Store the assignment `SPACEMEN_GSLT_1=<token>` in
  `/etc/playbound-spacemen.env` as root with mode 0600. During installation,
  systemd's LoadCredential makes that file available privately to the agent.
  Use a token reserved for this test. Rentals supply their own tokens.
- **Don't Starve Together** requires a private Klei cluster token for the test
  room. On a default installation its file is
  `/var/lib/playbound-host/dont-starve-together-servers-rooms/pb-est-dont-starve-together/PlayBound/Cluster_1/cluster_token.txt`.
  The shortened name comes from the last 24 characters of the test party ID.
  Keep this file readable only by the service account. Do not reuse customer credentials.

## Checking the Mindustry and Factorio campaigns

Run from the agent directory on a Linux test host with both game packages
preloaded. Use a throwaway home, an unprivileged account and an isolated
network. The test does not contact the PlayBound API or create public events.

```sh
work=$(mktemp -d /var/tmp/pb-mission-check-XXXXXXXX)
chmod 751 "$work"
install -d -m 700 -o playbound -g playbound "$work/runtime"
unshare --mount --net bash -eu -c '
  mount -t sysfs sysfs /sys
  ip link set lo up
  exec runuser -u playbound -- env -i HOME="$1/runtime" PATH=/usr/bin:/bin LANG=C.UTF-8 node checkCoopServers.js
' check "$work"
cat "$work/runtime/coop-results.json"
```

The Mindustry test sends two synthetic seats through the private command
handler, then advances waves and clears enemies by script. Factorio uses a
simulated roster and offline settings only inside the disposable room. Its
assemblers and furnaces craft the actual items, with accelerated time and
supplied ingredients. Neither test writes a completion record directly.

The sanitized results in `tests/coop-results.json` exercise disk reads, the
HTTP client and MongoDB reconnects in `campaignHost.integration.test.ts`.
Durations reflect the automated run. Check verified account joins, reconnects
and completion with a signed-in crew separately. These tests produce no video.

## Games this host covers

Installed by default (must show `true` in `/health` after `install.sh`):
OpenRA, OpenTTD, Luanti/Minetest, Mindustry, YSoccer (built from source if the
GitHub release asset is missing), Hedgewars (`hedgewars-server`), Warzone 2100,
Freeciv, BZFlag, SuperTuxKart, OpenArena, TripleA, 0 A.D., Mr. Boom, Xonotic,
Wolfenstein: Enemy Territory (`etlded`), Freedoom (`zandronum-server`), Hurry Curry (`hurrycurry-server`), and OpenMOHAA (`omohaaded`). OpenMOHAA's
licensed `main/Pak*.pk3` data must be copied from an owned MOHAA installation;
`install.sh` installs only the open-source dedicated binary.

Skip Xonotic with `SKIP_XONOTIC=1`. Unvanquished stays manual (updater tree).

**Not VPS-hosted** (adapters are `direct-ip` / lobby — party Join Game will not
spawn a dedicated process): KeeperFX, Marathon / Aleph One, TES3MP, Wesnoth,
FlightGear, Unvanquished, Beyond All Reason, Zero-K, and closed
platforms.
