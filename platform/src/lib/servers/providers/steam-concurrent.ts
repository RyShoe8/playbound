/**
 * Steam concurrent player count via ISteamUserStats/GetNumberOfCurrentPlayers.
 *
 * Used for closed MMOs without a public master list (e.g. Villagers and Heroes).
 * Returns one synthetic "server" row so existing liveActivity / PlayingNowBadge
 * sums work unchanged.
 *
 * The key is optional — this endpoint is public. See fetchSteamConcurrentPlayers.
 *
 * Every figure here counts Steam clients only, so it is a floor rather than a
 * total for anything also sold or launched elsewhere. Keep labels plain: the
 * row already appends "(Steam players only)".
 */

import type { GameServer } from "../types";

const STEAM_PLAYERS_URL =
  "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/";

let warnedMissingKey = false;

function steamApiKey(): string | null {
  const key = process.env.STEAM_WEB_API_KEY?.trim();
  return key || null;
}

export async function fetchSteamConcurrentPlayers(
  appId: number,
  opts?: { label?: string }
): Promise<GameServer[]> {
  /*
   * The key is optional here. GetNumberOfCurrentPlayers is a public endpoint —
   * verified against CS2, TF2, War Thunder, SWTOR, Marathon 2, TES Arena and
   * HoloCure with no key at all, all answering result 1 with a real count.
   *
   * This used to return an empty list whenever STEAM_WEB_API_KEY was unset,
   * which silently zeroed the player count for every game that depends on this
   * provider. Sent when we have one, since a keyed request gets the friendlier
   * rate limit, and simply omitted when we do not.
   */
  const key = steamApiKey();
  if (!key && !warnedMissingKey) {
    console.warn(
      "[servers] steam-concurrent: STEAM_WEB_API_KEY is not set — using the public endpoint unkeyed"
    );
    warnedMissingKey = true;
  }

  const url = new URL(STEAM_PLAYERS_URL);
  if (key) url.searchParams.set("key", key);
  url.searchParams.set("appid", String(appId));

  const res = await fetch(url.toString(), {
    headers: {
      "user-agent": "PlayBound/1.0",
      accept: "application/json",
    },
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`Steam GetNumberOfCurrentPlayers returned ${res.status}`);
  }

  const data = (await res.json()) as {
    response?: { result?: number; player_count?: number };
  };
  // result === 1 means success per Steam docs.
  if (data.response?.result !== 1) {
    throw new Error("Steam current-player count unavailable");
  }
  const players = data.response.player_count;
  if (typeof players !== "number" || !Number.isSafeInteger(players) || players < 0) {
    throw new Error("Steam current-player count unavailable: invalid response");
  }

  /*
   * "Steam players only" rather than "excludes mobile". Several games here are
   * played mostly somewhere else — War Thunder and SWTOR through their own
   * launchers, Old School RuneScape through Jagex's client and on phones — so
   * naming mobile as the single omission understated the gap by a lot. The
   * count is accurate for what it measures; the caption now says what that is.
   */
  const label = opts?.label ?? `Steam · app ${appId}`;
  return [
    {
      id: `steam-concurrent:${appId}`,
      name: `${label} (Steam players only)`,
      host: "steam",
      port: 0,
      players,
      maxPlayers: null,
      map: null,
      gameType: "steam-concurrent",
      location: null,
      protected: false,
    },
  ];
}

/**
 * Tomb Raider 1+2+3 is deliberately catalogued as one trilogy master. Steam
 * sells the same three classics as separate apps, so its Steam portion is the
 * sum of the three exact concurrent counts. Returning three labelled rows keeps
 * the components auditable while liveActivity performs the aggregate.
 */
export async function fetchTombRaider123Players(): Promise<GameServer[]> {
  const rows = await Promise.all([
    fetchSteamConcurrentPlayers(224960, { label: "Tomb Raider I (1996)" }),
    fetchSteamConcurrentPlayers(225300, { label: "Tomb Raider II (1997)" }),
    fetchSteamConcurrentPlayers(225320, { label: "Tomb Raider III (1998)" }),
  ]);
  return rows.flat();
}

/** Villagers and Heroes — Steam app 263540. */
export function fetchVillagersAndHeroesPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(263540, { label: "Villagers and Heroes" });
}

/** Asphalt Legends Unite — Steam app 922250. */
export function fetchAsphaltLegendsUnitePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(922250, { label: "Asphalt Legends Unite" });
}

/*
 * OpenCiv3 and OpenLara deliberately have no entry here.
 *
 * They used to report Civilization III Complete (app 3910) and Tomb Raider
 * 1996 (app 224960) as stand-ins. Those count people playing the original
 * commercial games — neither open-source project is on Steam — so the figure
 * described a different audience while carrying the project's name. Both are
 * offline single-player engines with no service, no accounts and no telemetry,
 * so there is nothing real to query and no proxy worth the misdirection.
 */

/** HoloCure — Save the Fans! — Steam app 2420510. */
export function fetchHoloCurePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2420510, { label: "HoloCure" });
}

/** Slapshot: Rebound — Steam app 1173370. */
export function fetchSlapshotReboundPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1173370, { label: "Slapshot: Rebound" });
}

/** Classic Marathon 2 — Steam app 2398490. */
export function fetchMarathon2Players(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2398490, { label: "Classic Marathon 2" });
}


/** War Thunder — Steam app 236390. */
export function fetchWarThunderPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(236390, { label: "War Thunder" });
}

/**
 * World of Sea Battle — Steam app 2948190.
 *
 * Was 2579170, which is not a Steam app at all: appdetails answers
 * success:false for it and the player-count call 404s. The game page had been
 * showing a server error rather than a population.
 */
export function fetchWorldOfSeaBattlePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2948190, { label: "World of Sea Battle" });
}


/** Star Wars: The Old Republic — Steam app 1286830. */
export function fetchSwtorPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1286830, { label: "Star Wars: The Old Republic" });
}

/** Mr. Boom — Steam app 1351050. */
export function fetchMrBoomPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1351050, { label: "Mr. Boom" });
}

/** Microsoft Allegiance — Steam app 700480. */
export function fetchAllegiancePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(700480, { label: "Microsoft Allegiance" });
}

/** Quake Champions — Steam app 611500. */
export function fetchQuakeChampionsPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(611500, { label: "Quake Champions" });
}

/** Dota 2 — Steam app 570. */
export function fetchDota2Players(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(570, { label: "Dota 2" });
}

/** Strikers Club — Steam app 1952920. */
export function fetchStrikersClubPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1952920, { label: "Strikers Club" });
}

/** Brawlhalla — Steam app 291550. */
export function fetchBrawlhallaPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(291550, { label: "Brawlhalla" });
}

/** Albion Online — Steam app 761890. */
export function fetchAlbionOnlinePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(761890, { label: "Albion Online" });
}

/** Guild Wars 2 — Steam app 1284210. */
export function fetchGuildWars2Players(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1284210, { label: "Guild Wars 2" });
}

/** The Lord of the Rings Online — Steam app 212500. */
export function fetchLotroPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(212500, { label: "The Lord of the Rings Online" });
}

/** DC Universe Online — Steam app 24200. */
export function fetchDcUniverseOnlinePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(24200, { label: "DC Universe Online" });
}

/** Warframe — Steam app 230410. */
export function fetchWarframePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(230410, { label: "Warframe" });
}

/** Apex Legends — Steam app 1172470. */
export function fetchApexLegendsPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1172470, { label: "Apex Legends" });
}

/** RollerCoaster Tycoon: Deluxe — Steam app 285310. */
export function fetchRollerCoasterTycoonPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(285310, { label: "RollerCoaster Tycoon: Deluxe" });
}

/** Endless Sky — Steam app 404410. */
export function fetchEndlessSkyPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(404410, { label: "Endless Sky" });
}

/** Naev — Steam app 598530. */
export function fetchNaevPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(598530, { label: "Naev" });
}

/** Asphalt Legends — Steam app 1815780. */
export function fetchAsphaltLegendsPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1815780, { label: "Asphalt Legends" });
}

/** THE FINALS — Steam app 2073850. */
export function fetchTheFinalsPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2073850, { label: "THE FINALS" });
}

/** EVE Online — Steam app 8500. */
export function fetchEveOnlinePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(8500, { label: "EVE Online" });
}

/** Enlisted — Steam app 2051620. */
export function fetchEnlistedPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2051620, { label: "Enlisted" });
}

/** MARVEL SNAP — Steam app 1997040. */
export function fetchMarvelSnapPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(1997040, { label: "MARVEL SNAP" });
}

/** Palia — Steam app 2707930. */
export function fetchPaliaPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2707930, { label: "Palia" });
}

/** Where Winds Meet — Steam app 3564740. */
export function fetchWhereWindsMeetPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(3564740, { label: "Where Winds Meet" });
}

/** Tom Clancy's Rainbow Six Siege — Steam app 359550. */
export function fetchRainbowSixSiegePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(359550, { label: "Rainbow Six Siege" });
}

/** Once Human — Steam app 2139460. */
export function fetchOnceHumanPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2139460, { label: "Once Human" });
}

/** Path of Exile — Steam app 238960. Not Path of Exile 2 (app 2694490), a separate game. */
export function fetchPathOfExilePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(238960, { label: "Path of Exile" });
}

/** Star Trek Online — Steam app 9900. */
export function fetchStarTrekOnlinePlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(9900, { label: "Star Trek Online" });
}

/**
 * Quake II — Steam app 2320, which is the 2023 Enhanced remaster.
 *
 * PlayBound's recipe installs the GOG build, so this is Steam clients only and
 * not the whole population — the Enhanced build's own crossplay backend covers
 * GOG, Xbox, PlayStation and Switch players too and exposes no public total.
 * Per docs/player-counts.md that makes this a "Playing on Steam" figure, which
 * is the narrowest truthful label available, rather than a count of everyone
 * currently in a Quake II match.
 */
export function fetchQuakeIIPlayers(): Promise<GameServer[]> {
  return fetchSteamConcurrentPlayers(2320, { label: "Quake II" });
}

// Gold includes two separately running Steam apps. If either endpoint fails,
// let the registry use its stale fallback instead of reporting a partial total.
export async function fetchSupremeCommanderGoldPlayers(): Promise<GameServer[]> {
  const rows = await Promise.all([
    fetchSteamConcurrentPlayers(9350, { label: "Supreme Commander" }),
    fetchSteamConcurrentPlayers(9420, { label: "Supreme Commander: Forged Alliance" }),
  ]);
  return rows.flat();
}
