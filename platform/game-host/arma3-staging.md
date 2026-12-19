# Arma 3 base rentals and separate Workshop staging

Extreme subscriptions in us-central can select the base server. Each room uses a private Unix identity, two CPU cores and 4096 MiB. The supervisor mounts the verified read-only Rogly package and writes a room-specific configuration. The five built-in templates have their own role limits. No persistent world or custom mission uploads are offered.

Keep PLAYBOUND_ARMA3_STAGING off on production. It is only for party staging. The paid route requires a customer identity and rejects mod lists and conversion editions. The operator approved paid hosting. The [server license](https://store.steampowered.com/eula/107410_eula_0) contains commercial restrictions and no separate publisher permission was verified here. Offline checks cover configuration and isolation. The live checks below have not been performed.

## Staging setup

1. Provision the Linux Arma 3 Dedicated Server from Steam app 233780 using an authorized account. Keep credentials outside PlayBound. Under `GAME_HOST_GAMES_DIR/arma-3` the host needs an executable `arma3server_x64`, the matching runtime libraries, BattlEye, `addons` and `keys`. Keep shared assets read-only to the game process. Give the agent a private writable home for per-room profiles.
2. For Cold War Rearmed III, prepare matching client and server Workshop revisions. Put each mod under `arma-3/workshop/<id>/addons` with Linux-compatible casing. Install the reviewed server keys for these revisions. Verify CBA_A3 (450814997), CUP Weapons (497660133), Units (497661914), Vehicles (541888371), Terrains Core (583496184) and Cold War Rearmed III (2316343124). Provide a compatible multiplayer mission. The Workshop conversion alone does not provide the mission pack.
3. Reserve UDP 2402–2425 for four rooms with six ports each. Verify the query endpoint on the game port plus one. Enable `PLAYBOUND_ARMA3_STAGING=1` in the staging platform and host processes and restart them. Leave production unchanged.

## Acceptance

- Start an official party and a Cold War Rearmed III party concurrently. Check distinct profiles, correct client mod lists, advertised connect endpoints and no cross-room configuration.
- Join each from two real clients using the party flow. Verify password rejection, a playable mission, human occupancy at zero, one and two, disconnects, reconnects and slot limits. Compare room counts with the clients, separately from Steam-wide concurrency.
- Confirm a missing required mod prevents startup. Check failed query, stop, restart and automatic cleanup. Confirm all ports are released. Remove the staging flag on both services after testing and record the observed results before promotion.
- Run FDFMOD separately on Cold War Assault Remastered using its existing UDP 1985–2005 pool. Verify a human join with matching FDF data. SimCity 2000 and OpenSC2K have no server path.
