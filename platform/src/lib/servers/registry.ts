import { hasHostedOccupancy } from "@/lib/communityHosting/occupancySources";
import { directoryEditions } from "./directoryEditions";
import { activityTotals, editionPopulation } from "./populationSummary";
import { catalogIntegrationEntries, catalogIntegrations } from "@/lib/integrations/overlay";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import { fetchSrb2Servers, fetchSrb2PlayerCount, fetchSrb2KartServers, fetchSrb2KartPlayerCount, fetchRingRacersServers, fetchRingRacersPlayerCount } from "./providers/srb2";
import { getServerLobbyAuth } from "@/lib/catalog";
import dbConnect from "@/lib/db";
import { loadSnapshot, type SnapshotRow, type Totals } from "./snapshot";
import { instanceMemo } from "@/lib/instanceMemo";
import ServerListSnapshot from "@/lib/models/ServerListSnapshot";
import { listJoinableCommunityServers } from "@/lib/communityHosting/discovery";
import { fetchBeyondAllReasonServers } from "./providers/beyond-all-reason";
import { fetchFlightGearServers } from "./providers/flightgear";
import { fetchFreecivServers } from "./providers/freeciv";
import { fetchHurryCurryServers } from "./providers/hurry-curry";
import { fetchLuantiServers } from "./providers/luanti";
import { fetchOpenArenaServers, fetchUrbanTerrorServers, fetchUrbanTerrorPlayerCount } from "./providers/openarena";
import { fetchRebornServers } from "./providers/battlefield1943";
import { fetchOpenRaPlayerCount, fetchOpenRaServers } from "./providers/openra";
import { fetchHedgewarsServers, fetchRemoteMaster, fetchViaAdapterOrDirect } from "./providers/remote";
import { fetchSuperTuxKartServers } from "./providers/supertuxkart";
import { fetchTeeworldsServers } from "./providers/teeworlds";
import {
  fetchHypersomniaPlayerCount,
  fetchHypersomniaServers,
} from "./providers/hypersomnia";
import {
  fetchHorizonXiPlayerCount,
  fetchHorizonXiServers,
} from "./providers/horizonxi";
import { fetchSteamServerList } from "./providers/steam-server-list";
import { fetchTeamFortress2Servers } from "./providers/team-fortress-2";
import { fetchSpaceStation14Servers } from "./providers/space-station-14";
import { fetchStarCraftServers } from "./providers/starcraft";
import { fetchWolfensteinEnemyTerritoryServers } from "./providers/wolfenstein-enemy-territory";
import { fetchAsheronsCallServers } from "./providers/asherons-call";
import { fetchCounterStrike2Servers } from "./providers/counter-strike-2";
import { fetchOldSchoolRuneScapeServers } from "./providers/old-school-runescape";
import { fetchStarWarsGalaxiesServers } from "./providers/star-wars-galaxies";
import { fetchMorrowindServers } from "./providers/morrowind";
import { fetchRenegadeXServers } from "./providers/renegade-x";
import {
  fetchOpenMohaaPlayerCount,
  fetchOpenMohaaServers,
} from "./providers/openmohaa";
import {
  fetchSteamConcurrentPlayers,
  fetchSupremeCommanderGoldPlayers,
  fetchTombRaider123Players,
  fetchVillagersAndHeroesPlayers,
  fetchAsphaltLegendsUnitePlayers,
  fetchHoloCurePlayers,
  fetchMarathon2Players,
  fetchWarThunderPlayers,
  fetchWorldOfSeaBattlePlayers,
  fetchSlapshotReboundPlayers,
  fetchSwtorPlayers,
  fetchMrBoomPlayers,
  fetchAllegiancePlayers,
  fetchQuakeChampionsPlayers,
  fetchDota2Players,
  fetchStrikersClubPlayers,
  fetchBrawlhallaPlayers,
  fetchAlbionOnlinePlayers,
  fetchGuildWars2Players,
  fetchLotroPlayers,
  fetchDcUniverseOnlinePlayers,
  fetchWarframePlayers,
  fetchApexLegendsPlayers,
  fetchRollerCoasterTycoonPlayers,
  fetchEndlessSkyPlayers,
  fetchNaevPlayers,
  fetchAsphaltLegendsPlayers,
  fetchTheFinalsPlayers,
  fetchEveOnlinePlayers,
  fetchEnlistedPlayers,
  fetchMarvelSnapPlayers,
  fetchPaliaPlayers,
  fetchWhereWindsMeetPlayers,
  fetchRainbowSixSiegePlayers,
  fetchOnceHumanPlayers,
  fetchPathOfExilePlayers,
  fetchStarTrekOnlinePlayers,
  fetchQuakeIIPlayers,
} from "./providers/steam-concurrent";
import { fetchZeroKServers } from "./providers/zero-k";
import { fetchLeagueOfLegendsServers } from "./providers/league-of-legends";
import { fetchGenshinImpactServers } from "./providers/genshin-impact";
import { fetchTripleAServers } from "./providers/triplea";
import { hasServerBrowser } from "./browserGames";
import { fetchRimworldServers } from "./providers/rimworld";
import { fetchArmaCwrServers } from "./providers/arma-cwr";
import { fetchUnturnedServers, fetchUnturnedPlayerCount } from "./providers/unturned";
import { isUpstreamTimeout } from "./errors";
import type { GameServer, ServerListResult, ServerProvider } from "./types";
import { MAX_SERVERS } from "./types";

// A broken upstream must not be hammered by every game page and catalog
// refresh. This is per warm serverless instance; hosted rooms remain visible.
const FAILED_SOURCE_RETRY_MS = 60_000;
const failedSources = new Map<string, { until: number; message: string }>();
const inFlightSources = new Map<string, Promise<GameServer[]>>();

function fetchSourceOnce(slug: string, provider: ServerProvider): Promise<GameServer[]> {
  const running = inFlightSources.get(slug);
  if (running) return running;
  const request = Promise.resolve().then(() => provider.fetchServers()).finally(() => {
    inFlightSources.delete(slug);
  });
  inFlightSources.set(slug, request);
  return request;
}

function reportSourceFailure(slug: string, error: unknown): string {
  const message = error instanceof Error ? error.message : "Failed to load servers";
  if (isUpstreamTimeout(error) || /returned (?:4\d\d|5\d\d)|unavailable|ECONNREFUSED|aborted due to timeout/i.test(message)) {
    console.warn(`[servers] ${slug}: upstream server list unavailable (${message})`);
  } else {
    console.error(`[servers] ${slug}:`, error);
  }
  return message;
}

// Counting semantics, source priority, and zero-vs-unknown rules are documented
// in platform/docs/player-counts.md. Read that policy before adding a provider.

async function fetchRemoteWithLobbyAuth(slug: string): Promise<GameServer[]> {
  const auth = await getServerLobbyAuth(slug);
  return fetchRemoteMaster(slug, auth);
}

const providers: Record<string, ServerProvider> = {
  firestorm: {
    slug: "firestorm",
    // The same directory supplies party room names. It has no join addresses.
    fetchServers: async () => [],
    countOnly: true,
    fetchPlayerCount: async () => {
      const { firestormDirectory } = await import("./providers/firestorm");
      const { players, servers } = await firestormDirectory();
      return { players, servers };
    },
  },
  // Steam concurrent players only. A valid zero is different from an unreleased app.
  "crusader-no-remorse": {
    slug: "crusader-no-remorse",
    fetchServers: () => fetchSteamConcurrentPlayers(3066890, { label: "Crusader: No Remorse" }),
  },
  "far-cry": {
    slug: "far-cry",
    fetchServers: () => fetchSteamConcurrentPlayers(13520, { label: "Far Cry" }),
  },
  "freespace-2": {
    slug: "freespace-2",
    fetchServers: () => fetchSteamConcurrentPlayers(273620, { label: "FreeSpace 2" }),
  },
  "hotline-miami": {
    slug: "hotline-miami",
    fetchServers: () => fetchSteamConcurrentPlayers(219150, { label: "Hotline Miami" }),
  },
  "iron-commando": {
    slug: "iron-commando",
    fetchServers: () => fetchSteamConcurrentPlayers(418640, { label: "Iron Commando" }),
  },
  "return-to-castle-wolfenstein": {
    slug: "return-to-castle-wolfenstein",
    fetchServers: () => fetchSteamConcurrentPlayers(9010, { label: "Return to Castle Wolfenstein" }),
  },
  "arcane-merchant": {
    slug: "arcane-merchant",
    fetchServers: () => fetchSteamConcurrentPlayers(4086760, { label: "Arcane Merchant" }),
  },
  "mass-effect-legendary-edition": {
    slug: "mass-effect-legendary-edition",
    fetchServers: () => fetchSteamConcurrentPlayers(1328670, { label: "Mass Effect Legendary Edition" }),
  },
  "parking-garage-rally-circuit": {
    slug: "parking-garage-rally-circuit",
    fetchServers: () => fetchSteamConcurrentPlayers(2737300, { label: "Parking Garage Rally Circuit" }),
  },
  "star-wars-dark-forces-remaster": {
    slug: "star-wars-dark-forces-remaster",
    fetchServers: () => fetchSteamConcurrentPlayers(2292260, { label: "Star Wars: Dark Forces Remaster" }),
  },
  "monday-night-combat": {
    slug: "monday-night-combat",
    fetchServers: () => fetchSteamConcurrentPlayers(63200, { label: "Monday Night Combat" }),
  },
  "smith-and-winston": {
    slug: "smith-and-winston",
    fetchServers: () => fetchSteamConcurrentPlayers(942250, { label: "Smith and Winston" }),
  },
  "zombies-ate-my-neighbors-and-ghoul-patrol": {
    slug: "zombies-ate-my-neighbors-and-ghoul-patrol",
    fetchServers: () => fetchSteamConcurrentPlayers(1137970, { label: "Zombies Ate My Neighbors and Ghoul Patrol" }),
  },
  "arma-cold-war-assault-remastered": { slug: "arma-cold-war-assault-remastered", fetchServers: fetchArmaCwrServers },
  srb2: { slug: "srb2", fetchServers: fetchSrb2Servers, fetchPlayerCount: fetchSrb2PlayerCount },
  srb2kart: { slug: "srb2kart", fetchServers: fetchSrb2KartServers, fetchPlayerCount: fetchSrb2KartPlayerCount },
  "dr-robotniks-ring-racers": { slug: "dr-robotniks-ring-racers", fetchServers: fetchRingRacersServers, fetchPlayerCount: fetchRingRacersPlayerCount },
  "urban-terror": { slug: "urban-terror", fetchServers: fetchUrbanTerrorServers, fetchPlayerCount: fetchUrbanTerrorPlayerCount },
  unturned: { slug: "unturned", fetchServers: fetchUnturnedServers, fetchPlayerCount: fetchUnturnedPlayerCount },
  rimworld: { slug: "rimworld", fetchServers: fetchRimworldServers },
  openra: { slug: "openra", fetchServers: fetchOpenRaServers, fetchPlayerCount: fetchOpenRaPlayerCount },
  luanti: { slug: "luanti", fetchServers: fetchLuantiServers },
  // First-party registry; servers opt in with the server's --register flag.
  "hurry-curry": { slug: "hurry-curry", fetchServers: fetchHurryCurryServers },
  // Listing + detail enrich runs on the always-on Master Adapter (~2 min)
  openttd: { slug: "openttd", fetchServers: () => fetchRemoteMaster("openttd") },
  // UDP query_port enrichment runs on the always-on Master Adapter
  veloren: { slug: "veloren", fetchServers: () => fetchRemoteMaster("veloren") },
  "beyond-all-reason": {
    slug: "beyond-all-reason",
    fetchServers: fetchBeyondAllReasonServers,
  },
  supertuxkart: { slug: "supertuxkart", fetchServers: fetchSuperTuxKartServers },
  xonotic: { slug: "xonotic", fetchServers: () => fetchRemoteMaster("xonotic") },
  unvanquished: { slug: "unvanquished", fetchServers: () => fetchRemoteMaster("unvanquished") },
  mindustry: { slug: "mindustry", fetchServers: () => fetchRemoteMaster("mindustry") },
  hedgewars: { slug: "hedgewars", fetchServers: fetchHedgewarsServers },
  "battle-for-wesnoth": {
    slug: "battle-for-wesnoth",
    fetchServers: () => fetchRemoteWithLobbyAuth("battle-for-wesnoth"),
  },
  "warzone-2100": {
    slug: "warzone-2100",
    fetchServers: () => fetchRemoteMaster("warzone-2100"),
  },
  "zero-k": {
    slug: "zero-k",
    fetchServers: fetchZeroKServers,
  },
  "0ad": { slug: "0ad", fetchServers: () => fetchRemoteWithLobbyAuth("0ad") },
  "asherons-call": {
    slug: "asherons-call",
    fetchServers: fetchAsheronsCallServers,
  },
  // Space Station 14 official Hub API
  "space-station-14": {
    slug: "space-station-14",
    fetchServers: fetchSpaceStation14Servers,
  },
  starcraft: {
    slug: "starcraft",
    fetchServers: fetchStarCraftServers,
  },
  morrowind: {
    slug: "morrowind",
    fetchServers: () =>
      fetchViaAdapterOrDirect("morrowind", fetchMorrowindServers),
  },
  tes3mp: {
    slug: "tes3mp",
    fetchServers: () =>
      fetchViaAdapterOrDirect("tes3mp", fetchMorrowindServers),
  },
  "wolfenstein-enemy-territory": {
    slug: "wolfenstein-enemy-territory",
    fetchServers: fetchWolfensteinEnemyTerritoryServers,
  },
  "counter-strike-2": {
    slug: "counter-strike-2",
    fetchServers: fetchCounterStrike2Servers,
  },
  // Testing catalog games — visible to testers/admins via includeTesting; public
  // homepage Active Players stays published-only until status flips.
  freeciv: { slug: "freeciv", fetchServers: fetchFreecivServers },
  "battlefield-1943": { slug: "battlefield-1943", fetchServers: fetchRebornServers },
  openarena: { slug: "openarena", fetchServers: fetchOpenArenaServers },
  teeworlds: { slug: "teeworlds", fetchServers: fetchTeeworldsServers },
  flightgear: { slug: "flightgear", fetchServers: fetchFlightGearServers },
  "team-fortress-2": {
    slug: "team-fortress-2",
    fetchServers: fetchTeamFortress2Servers,
  },
  // Steam lists game AppIDs here, not the dedicated server depot IDs.
  "fistful-of-frags": {
    slug: "fistful-of-frags",
    fetchServers: () => fetchSteamServerList({ appId: 265630, label: "Fistful of Frags", defaultGameDir: "fof", includeConcurrentTotal: true }),
  },
  "no-more-room-in-hell": {
    slug: "no-more-room-in-hell",
    fetchServers: () => fetchSteamServerList({ appId: 224260, label: "No More Room in Hell", defaultGameDir: "nmrih", includeConcurrentTotal: true }),
  },
  "counter-strike-source": {
    slug: "counter-strike-source",
    fetchServers: () => fetchSteamServerList({ appId: 240, label: "Counter-Strike: Source", defaultGameDir: "cstrike", includeConcurrentTotal: true }),
  },
  // Steam concurrent only
  "villagers-and-heroes": {
    slug: "villagers-and-heroes",
    fetchServers: fetchVillagersAndHeroesPlayers,
  },
  "asphalt-legends-unite": {
    slug: "asphalt-legends-unite",
    fetchServers: fetchAsphaltLegendsUnitePlayers,
  },
  holocure: {
    slug: "holocure",
    fetchServers: fetchHoloCurePlayers,
  },
  "slapshot-rebound": {
    slug: "slapshot-rebound",
    fetchServers: fetchSlapshotReboundPlayers,
  },
  alephone: {
    slug: "alephone",
    fetchServers: fetchMarathon2Players,
  },
  "marathon-2": {
    slug: "marathon-2",
    fetchServers: fetchMarathon2Players,
  },
  "war-thunder": {
    slug: "war-thunder",
    fetchServers: fetchWarThunderPlayers,
  },
  "world-of-sea-battle": {
    slug: "world-of-sea-battle",
    fetchServers: fetchWorldOfSeaBattlePlayers,
  },
  /*
   * Jagex's own world list, not Steam concurrents. Steam reported 2,122 for a
   * game whose world list totalled 132,303 at the same moment — hardly anyone
   * launches OSRS through Steam.
   */
  "old-school-runescape": {
    slug: "old-school-runescape",
    fetchServers: fetchOldSchoolRuneScapeServers,
  },
  /*
   * The published game is star-wars-the-old-republic; "swtor" was a second
   * record created from seed and never published, so the count was being
   * served to a page nobody could reach. Both are registered because the
   * short slug is still what people search for.
   */
  "star-wars-the-old-republic": {
    slug: "star-wars-the-old-republic",
    fetchServers: fetchSwtorPlayers,
  },
  swtor: {
    slug: "swtor",
    fetchServers: fetchSwtorPlayers,
  },
  /*
   * Only SWG Legends of the four shards publishes a live count; see the
   * provider for what the other three offer instead.
   */
  "star-wars-galaxies": {
    slug: "star-wars-galaxies",
    // Cloudflare answers 403 to Vercel and 200 to the same headers from an
    // ordinary network, so the adapter is tried first and this is the fallback.
    fetchServers: () =>
      fetchViaAdapterOrDirect("star-wars-galaxies", fetchStarWarsGalaxiesServers),
  },
  /*
   * Hypersomnia's own masterserver list. Counts humans only — `num_online_humans`
   * rather than `num_playing`, because official instances run bots and the
   * latter includes them. Private and LAN servers never register, so this is a
   * floor, and rooms PlayBound hosts are deliberately unadvertised.
   */
  hypersomnia: {
    slug: "hypersomnia",
    fetchServers: fetchHypersomniaServers,
    fetchPlayerCount: fetchHypersomniaPlayerCount,
  },
  /*
   * Final Fantasy XI is counted from HorizonXI's own live figure, the same one
   * its website shows. Retail FFXI has no comparable public source and its
   * Steam app covers a small slice of a game sold mostly elsewhere, so the two
   * are never combined. Scope is the Horizon server, which is the only route
   * PlayBound installs.
   */
  "final-fantasy-xi": {
    slug: "final-fantasy-xi",
    fetchServers: fetchHorizonXiServers,
    fetchPlayerCount: fetchHorizonXiPlayerCount,
  },
  /*
   * Quake II is Steam concurrency for app 2320 (the Enhanced remaster), which
   * is a "Playing on Steam" floor and not the whole population: PlayBound
   * installs the GOG build, and the remaster's crossplay backend also carries
   * GOG and console players while exposing no public total.
   */
  "quake-ii-enhanced": {
    slug: "quake-ii-enhanced",
    fetchServers: fetchQuakeIIPlayers,
  },
  mrboom: {
    slug: "mrboom",
    fetchServers: fetchMrBoomPlayers,
  },
  "microsoft-allegiance": {
    slug: "microsoft-allegiance",
    fetchServers: fetchAllegiancePlayers,
  },
  allegiance: {
    slug: "allegiance",
    fetchServers: fetchAllegiancePlayers,
  },
  "quake-champions": {
    slug: "quake-champions",
    fetchServers: fetchQuakeChampionsPlayers,
  },
  "league-of-legends": {
    slug: "league-of-legends",
    fetchServers: fetchLeagueOfLegendsServers,
  },
  "dota-2": {
    slug: "dota-2",
    fetchServers: fetchDota2Players,
  },
  "genshin-impact": {
    slug: "genshin-impact",
    fetchServers: fetchGenshinImpactServers,
  },
  triplea: {
    slug: "triplea",
    fetchServers: fetchTripleAServers,
  },
  "strikers-club": {
    slug: "strikers-club",
    fetchServers: fetchStrikersClubPlayers,
  },
  brawlhalla: {
    slug: "brawlhalla",
    fetchServers: fetchBrawlhallaPlayers,
  },
  "albion-online": {
    slug: "albion-online",
    fetchServers: fetchAlbionOnlinePlayers,
  },
  "guild-wars-2": {
    slug: "guild-wars-2",
    fetchServers: fetchGuildWars2Players,
  },
  "lord-of-the-rings-online": {
    slug: "lord-of-the-rings-online",
    fetchServers: fetchLotroPlayers,
  },
  "dc-universe-online": {
    slug: "dc-universe-online",
    fetchServers: fetchDcUniverseOnlinePlayers,
  },
  warframe: {
    slug: "warframe",
    fetchServers: fetchWarframePlayers,
  },
  "apex-legends": {
    slug: "apex-legends",
    fetchServers: fetchApexLegendsPlayers,
  },
  "rollercoaster-tycoon": {
    slug: "rollercoaster-tycoon",
    fetchServers: fetchRollerCoasterTycoonPlayers,
  },
  "endless-sky": {
    slug: "endless-sky",
    fetchServers: fetchEndlessSkyPlayers,
  },
  naev: {
    slug: "naev",
    fetchServers: fetchNaevPlayers,
  },
  "asphalt-legends": {
    slug: "asphalt-legends",
    fetchServers: fetchAsphaltLegendsPlayers,
  },
  "the-finals": {
    slug: "the-finals",
    fetchServers: fetchTheFinalsPlayers,
  },
  "eve-online": {
    slug: "eve-online",
    fetchServers: fetchEveOnlinePlayers,
  },
  enlisted: {
    slug: "enlisted",
    fetchServers: fetchEnlistedPlayers,
  },
  "marvel-snap": {
    slug: "marvel-snap",
    fetchServers: fetchMarvelSnapPlayers,
  },
  palia: {
    slug: "palia",
    fetchServers: fetchPaliaPlayers,
  },
  "where-winds-meet": {
    slug: "where-winds-meet",
    fetchServers: fetchWhereWindsMeetPlayers,
  },
  "rainbow-six-siege": {
    slug: "rainbow-six-siege",
    fetchServers: fetchRainbowSixSiegePlayers,
  },
  "once-human": {
    slug: "once-human",
    fetchServers: fetchOnceHumanPlayers,
  },
  "path-of-exile": {
    slug: "path-of-exile",
    fetchServers: fetchPathOfExilePlayers,
  },
  "star-trek-online": {
    slug: "star-trek-online",
    fetchServers: fetchStarTrekOnlinePlayers,
  },
  // Newly catalogued commercial classics. These are exact Steam App IDs, so
  // the rows are labelled Steam-only and are never presented as the whole
  // cross-store population. See docs/player-counts.md.
  "supreme-commander-gold-edition": {
    slug: "supreme-commander-gold-edition",
    fetchServers: fetchSupremeCommanderGoldPlayers,
  },
  "stronghold-crusader-hd": {
    slug: "stronghold-crusader-hd",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(40970, { label: "Stronghold Crusader HD" }),
  },
  "s-t-a-l-k-e-r-shadow-of-chernobyl": {
    slug: "s-t-a-l-k-e-r-shadow-of-chernobyl",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(4500, { label: "S.T.A.L.K.E.R.: Shadow of Chernobyl" }),
  },
  "s-t-a-l-k-e-r-call-of-pripyat": {
    slug: "s-t-a-l-k-e-r-call-of-pripyat",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(41700, { label: "S.T.A.L.K.E.R.: Call of Pripyat" }),
  },
  "star-wars-knights-of-the-old-republic": {
    slug: "star-wars-knights-of-the-old-republic",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(32370, { label: "Star Wars: Knights of the Old Republic" }),
  },
  "star-wars-knights-of-the-old-republic-ii-the-sith-lords": {
    slug: "star-wars-knights-of-the-old-republic-ii-the-sith-lords",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(208580, { label: "KOTOR II: The Sith Lords" }),
  },
  "thief-gold": {
    slug: "thief-gold",
    fetchServers: () => fetchSteamConcurrentPlayers(211600, { label: "Thief Gold" }),
  },
  "thief-2-the-metal-age": {
    slug: "thief-2-the-metal-age",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(211740, { label: "Thief II: The Metal Age" }),
  },
  "ground-control-anthology": {
    slug: "ground-control-anthology",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(254820, { label: "Ground Control Anthology" }),
  },
  "ground-control-2-operation-exodus": {
    slug: "ground-control-2-operation-exodus",
    fetchServers: () =>
      fetchSteamConcurrentPlayers(254840, { label: "Ground Control II: Operation Exodus" }),
  },
  "tomb-raider-123": {
    slug: "tomb-raider-123",
    fetchServers: fetchTombRaider123Players,
  },
  "renegade-x": {
    slug: "renegade-x",
    fetchServers: fetchRenegadeXServers,
  },
  // 333networks GameSpy-style master (credit 333networks). OpenMoHAA clients
  // join the shared `mohaa` list; cache ≥8 min per their polling policy.
  openmohaa: {
    slug: "openmohaa",
    fetchServers: fetchOpenMohaaServers,
    fetchPlayerCount: fetchOpenMohaaPlayerCount,
  },
  "medal-of-honor-allied-assault": {
    slug: "medal-of-honor-allied-assault",
    fetchServers: fetchOpenMohaaServers,
    fetchPlayerCount: fetchOpenMohaaPlayerCount,
  },
};

/**
 * Draft / catalog multiplayer titles without an honest public master or status API
 * in this pass (do not invent lobby rows). Revisit when a stable source exists:
 * - swg Infinity, Restoration and Beyond shards (Infinity advertises a weekly
 *   figure rather than a concurrent one, Restoration 403s automated requests,
 *   Beyond publishes nothing; SWG Legends is wired)
 * - diablo-2 (Battle.net / closed)
 * - world-of-tanks, apex-legends, hearthstone, genshin-impact, dota-2,
 *   league-of-legends, valorant, quake-champions (matchmaking only; Riot and
 *   Blizzard titles publish neither a master list nor a concurrent count, and
 *   third-party player estimates are models rather than measurements)
 * - war-thunder, world-of-sea-battle, star-wars-the-old-republic, marathon-2
 *   (Steam concurrent count only; no public server browser exists)
 * - tes-arena (single-player only; a 1994 game with no multiplayer has no place
 *   in a server browser, and the Steam count went with it since the registry is
 *   what supplies both)
 * - freedoom, lincity-ng, daggerfall, pixreveal (not server-browser games)
 * - unreal-tournament-2004 (333networks lists its servers, but UT2004 reports
 *   bots inside numplayers and the list has no bot number to subtract)
 * - gamebuddies-io (browser party; no public master)
 * - bombsquad (Ballistica public parties are in-client only; no official
 *   complete HTTP master list for PlayBound to browse or sum)
 * - openciv3, tomb-raider-123 (offline single-player games with no service to query;
 *   they previously reported Civilization III and Tomb Raider 1996 Steam counts
 *   as proxies, which measured a different audience under the project's name)
 * - keeperfx (direct-IP multiplayer arranged via Discord; the masterserver in
 *   dkfans/keeperfx-masterserver is not deployed anywhere public)
 * - outrun (single-player only; no multiplayer of any kind and no service to
 *   query. The convenient proxy here would have been a SEGA OutRun Steam app,
 *   which measures a different game by a different publisher — the same mistake
 *   openciv3 and tomb-raider-123 above were corrected for)
 *
 * Slugs that already advertise launchMethods "server" but still lack a provider
 * can be listed in UNSUPPORTED_SERVER_SLUGS so the launcher index can show them
 * as "coming soon" without a false "supported" flag.
 */
const UNSUPPORTED_SERVER_SLUGS = [] as const;

export {
  hasServerBrowser,
  isSingleMasterGame,
  listServerBrowserSlugs,
} from "./browserGames";

/**
 * The provider for a game: this file's entry, else one built from the catalog's
 * `integrations.playerCounter`. A Steam-only game needs no code here at all.
 */
function providerFor(slug: string): ServerProvider | undefined {
  if (Object.hasOwn(providers, slug)) return providers[slug];
  const counter = catalogIntegrations(slug)?.playerCounter;
  if (counter?.provider === "steam-concurrent") {
    return { slug, fetchServers: () => fetchSteamConcurrentPlayers(counter.appId, { label: counter.label ?? slug }) };
  }
  return undefined;
}

export function hasServerProvider(slug: string): boolean {
  return Boolean(providerFor(slug));
}

export function isKnownServerGame(slug: string): boolean {
  return hasServerBrowser(slug) || (UNSUPPORTED_SERVER_SLUGS as readonly string[]).includes(slug);
}

/** Every provider slug the server-list cron refreshes. */
export function serverProviderSlugs(): string[] {
  const fromCatalog = catalogIntegrationEntries().filter(([, cfg]) => cfg.playerCounter).map(([slug]) => slug);
  return [...new Set([...Object.keys(providers), ...fromCatalog])];
}

function mergeHosted(hosted: readonly GameServer[], servers: readonly GameServer[]): GameServer[] {
  const ownedAddresses = new Set(hosted.map((s) => `${s.host}:${s.port}`));
  // A registered PlayBound room may also appear on the game's public master.
  return [...hosted, ...servers.filter((s) => /^(?:wesnoth|hw):/.test(s.id) || !ownedAddresses.has(`${s.host}:${s.port}`))];
}

type SummaryRow = Omit<SnapshotRow, "servers">;

/*
 * Totals for every provider, without the server lists. Reading all ~90 full
 * lists for a player count took 23s in production; the summaries are a few
 * KB. Held per instance for 30 seconds.
 */
async function loadSummaries(): Promise<Map<string, SummaryRow>> {
  return instanceMemo("server-list-summaries", 30_000, async () => {
    await dbConnect();
    const rows = await ServerListSnapshot.find({}).select("-servers").lean<SummaryRow[]>();
    return new Map(rows.map((r) => [r.slug, r]));
  });
}

/**
 * Fetch one provider live and store the result. Only the cron calls this: a
 * failure keeps the last good list and records the error.
 */
export async function refreshServerListSnapshot(slug: string): Promise<{ slug: string; ok: boolean; servers: number; error?: string }> {
  const provider = providerFor(slug);
  if (!provider) return { slug, ok: false, servers: 0, error: "no provider" };
  await dbConnect();
  const fetchedAt = new Date();
  try {
    const [servers, playerCount] = await Promise.all([
      fetchSourceOnce(slug, provider),
      // A provider's own count is optional extra; one that cannot report a
      // count (SRB2Kart's master lists addresses only) must not cost the list.
      provider.fetchPlayerCount ? provider.fetchPlayerCount().catch(() => null) : Promise.resolve(null),
    ]);
    if (provider.countOnly && !playerCount) throw new Error("Player directory unavailable");
    const stored = servers.slice(0, MAX_SERVERS * 5);
    await ServerListSnapshot.updateOne(
      { slug },
      { $set: { servers: stored, playerCount, editionPlayers: editionPopulation(servers), totals: playerCount ?? activityTotals(servers), error: null, fetchedAt, okAt: fetchedAt } },
      { upsert: true }
    );
    return { slug, ok: true, servers: servers.length };
  } catch (err) {
    // Log a failure when it starts or changes, not every five minutes. The
    // cron's summary line still names every provider failing right now.
    const message = err instanceof Error ? err.message : "Failed to load servers";
    const previous = await ServerListSnapshot.findOne({ slug }).select("error").lean<{ error?: string | null }>();
    if (previous?.error !== message) reportSourceFailure(slug, err);
    await ServerListSnapshot.updateOne({ slug }, { $set: { error: message, fetchedAt } }, { upsert: true });
    return { slug, ok: false, servers: 0, error: message };
  }
}

/**
 * A game's public servers, from the cron's snapshot plus PlayBound-hosted
 * rooms. Never calls an upstream master.
 */
export async function listServersForGame(
  slug: string,
  hostedSnapshot?: readonly GameServer[]
): Promise<ServerListResult> {
  const provider = providerFor(slug);
  const hosted = hostedSnapshot
    ? hostedSnapshot.filter((server) => server.gameSlug === slug)
    : await listJoinableCommunityServers(slug);
  if (!provider) return hosted.length
    ? { supported: true, servers: hosted, updatedAt: new Date().toISOString() }
    : { supported: false, servers: [], updatedAt: new Date(0).toISOString() };
  let snap: SnapshotRow | undefined;
  try {
    snap = (await loadSnapshot(slug)) ?? undefined;
  } catch (err) {
    console.warn(`[servers] snapshot read failed: ${err instanceof Error ? err.message : err}`);
  }
  if (!snap) {
    return { supported: true, servers: [...hosted], updatedAt: new Date(0).toISOString(), error: "Server list not fetched yet" };
  }
  const updatedAt = new Date(snap.okAt || snap.fetchedAt).toISOString();
  return {
    supported: true,
    servers: mergeHosted(hosted, directoryEditions(slug, snap.servers || [])),
    updatedAt,
    ...(snap.error ? { error: snap.error } : {}),
  };
}

/** Fetch a provider live, as listServersForGame used to. For the cron and tests. */
export async function listServersForGameLive(
  slug: string,
  hostedSnapshot?: readonly GameServer[]
): Promise<ServerListResult> {
  /*
   * The clock is read after the fetch, not before it.
   *
   * `updatedAt` means "when this list was retrieved", so taking the reading
   * first was always slightly wrong — it timestamped the attempt rather than
   * the answer, and by up to the fifteen-second provider timeout.
   *
   * Cache Components makes it an error rather than an inaccuracy: a prerender
   * may not read the current time until it has read some real data first, and
   * this was the first statement in the function. That failed the build of the
   * homepage, whose live-servers section calls it for three games.
   *
   * The unsupported branch has no fetch to sit behind, and no list to
   * timestamp either, so it reports the epoch instead of inventing a reading.
   */
  const provider = providerFor(slug);
  const hosted = hostedSnapshot
    ? hostedSnapshot.filter((server) => server.gameSlug === slug)
    : await listJoinableCommunityServers(slug);
  if (!provider) return hosted.length
    ? { supported: true, servers: hosted, updatedAt: new Date().toISOString() }
    : { supported: false, servers: [], updatedAt: new Date(0).toISOString() };
  const failed = failedSources.get(slug);
  if (failed && Date.now() < failed.until) {
    return { supported: true, servers: hosted, updatedAt: new Date().toISOString(), error: failed.message };
  }
  try {
    const servers = await fetchSourceOnce(slug, provider);
    failedSources.delete(slug);
    return { supported: true, servers: mergeHosted(hosted, directoryEditions(slug, servers)), updatedAt: new Date().toISOString() };
  } catch (err) {
    const message = reportSourceFailure(slug, err);
    failedSources.set(slug, { until: Date.now() + FAILED_SOURCE_RETRY_MS, message });
    return { supported: true, servers: hosted, updatedAt: new Date().toISOString(), error: message };
  }
}

function withEditionPlayers(totals: Totals, editionPlayers?: Record<string, number>) {
  return editionPlayers && Object.keys(editionPlayers).length ? { ...totals, editionPlayers } : totals;
}

export async function getPlayerCountForGame(
  slug: string,
  hostedSnapshot?: readonly GameServer[]
): Promise<Totals & {editionPlayers?: Record<string,number>}> {
  await ensureCatalogIntegrations();
  const provider = providerFor(slug);
  if (!provider) {
    if (!hasHostedOccupancy(slug)) return { players: 0, servers: 0 };
    // Discovery applies public visibility and community enablement. Reuse
    // the caller's batch (including an empty batch) without another poll.
    const rooms = await listServersForGame(slug, hostedSnapshot);
    return withEditionPlayers(activityTotals(rooms.servers), editionPopulation(rooms.servers));
  }
  const summary = await loadSummaries().then(rows => rows.get(slug)).catch(() => undefined);
  if (summary?.playerCount) return withEditionPlayers(summary.playerCount, summary.editionPlayers);
  const hosted = hostedSnapshot
    ? hostedSnapshot.filter(server => server.gameSlug === slug)
    : await listJoinableCommunityServers(slug);
  if (summary?.totals && hosted.length === 0) return withEditionPlayers(summary.totals, summary.editionPlayers);
  const result = await listServersForGame(slug, hosted);
  const servers = result.servers ?? [];
  return withEditionPlayers(activityTotals(servers), editionPopulation(servers));
}
