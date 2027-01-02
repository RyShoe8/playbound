/**
 * Whether a game is played with other people — one answer, in one place.
 *
 * There were four of these. `launcherInstall.ts` and `playTogether/multiplayer.ts`
 * both exported a function called `isMultiplayerGame` with different rules,
 * DiscoverFilters had a third inline, and the launcher consumed whichever the
 * API happened to serve. On ten realistic games they disagreed six times:
 *
 *   - a co-op-only game counted for the party picker but was hidden by the
 *     discover page's own "Multiplayer only" filter
 *   - a game with a server browser was offered in the party picker and then
 *     refused on join, because the picker and the join check used different
 *     rules
 *   - hotseat, LAN and split-screen counted for the party system and nowhere
 *     else
 *
 * Two identically named functions in two modules is what let that drift: an
 * import looks correct either way. Hence one name, one module, no re-exports
 * that could grow their own logic later.
 *
 * Keep dependencies safe for the browser party picker.
 */

/**
 * What counts as multiplayer, matched against features and tags.
 *
 * Both fields are read on purpose. The canonical vocabulary in
 * `gamePayload.FEATURES` covers Multiplayer, Singleplayer and Co-op, and
 * `dropPlayModeTags` strips the first two from tags on save — but hotseat, LAN
 * and split-screen are not in FEATURES at all and live in tags, so a
 * features-only rule would miss exactly the cases this list exists to catch.
 *
 * Written as anchored patterns rather than substrings because the short ones
 * are dangerous: a bare "lan" matches island, planet, Highlander and Milan.
 */
const MULTIPLAYER_PATTERNS: readonly RegExp[] = [
  /multi[-\s]?player/i,
  /\bco[-\s]?op/i, // co-op, coop, cooperative
  /\bmmo/i, // mmo, mmorpg
  /\bpvp/i,
  /hot[-\s]?seat/i,
  /\blan\b/i, // word-bounded — see above
  /split[-\s]?screen/i,
  /\bteam play/i,
  /cross[-\s]?play/i,
  /dedicated server/i,
  /deathmatch|battle royale/i,
  /\bnetcode\b/i,
  /\branked ladder\b/i,
  /\bmatchmaking\b/i,
];

import { dedicatedIntegration } from "../gameHost/catalog";
import { enrolledRentalKeys } from "../gameHost/stagingGames";
import { guidedPartySlugs, isCouchPartySlug, isPartyAdapterSlug } from "./partyAdapterSlugs";
import { catalogIntegrations } from "../integrations/overlay";
import type { EditionInstallConfig } from "../editionTypes";
import { desktopRecipeVerdict } from "../integrations/installPlatforms";
import { editionLobbyClients, editionPartyClients, hasSteamPartyClients, matchesPartyClient } from "./partyClients";
import { gogPresenceProduct, usesGogDosBox } from "../gogPresence";
import type { LaunchFixes } from "../launchFixes";

type MultiplayerInput = {
  partyLaunchable?: boolean;
  slug?: string;
  features?: string[];
  tags?: string[];
  launchMethods?: string[];
  editions?: EditionMultiplayerInput[];
  /** Explicit override, when a curator has answered this directly. */
  multiplayer?: boolean;
};

/**
 * Games whose base title is singleplayer but which ship a multiplayer edition
 * a party can launch: RimWorld Together, and Daggerfall Online. The base
 * game's own multiplayer flag says no, so the answer has to come from the
 * editions or the Start Party button never appears for them.
 */
export function isEditionDrivenPartyGame(slug?: string | null): boolean {
  return slug === "stalker-anomaly" || slug === "rimworld" || slug === "daggerfall" || slug === "resident-evil"
    || hasSteamPartyClients(slug) || Boolean(slug && Object.hasOwn(editionPartyClients, slug));
}

function hasMultiplayerEdition(game: MultiplayerInput) {
  if (!isEditionDrivenPartyGame(game.slug)) return false;
  const required = game.slug && editionLobbyClients[game.slug];
  return game.editions?.some(ed => (!required || ed.slug === required) &&
    matchesPartyClient(game.slug!, ed) && editionSupportsPartyPlay(ed));
}

// A dedicated game can be picked by a party even if its catalog tags are
// incomplete. Keep edition-only recipes tied to the matching playable build.
function dedicatedParty(game: MultiplayerInput): boolean {
  const slug = game.slug;
  if (!slug) return false;
  const eligible = (edition?: string) => Boolean(dedicatedIntegration(slug, edition))
    || enrolledRentalKeys.includes(slug + ":" + (edition || "base"));
  return eligible() || Boolean(game.editions?.some(ed => ed.slug && eligible(ed.slug)));
}

/** Card CTA: local-only play must not be advertised as an online party. */
export function supportsOnlineMultiplayer(game: MultiplayerInput | null | undefined): boolean {
  if (!game) return false;
  if (dedicatedParty(game)) return true;
  if (hasMultiplayerEdition(game)) return true;
  if ((game as { isMultiplayer?: boolean }).isMultiplayer === false || game.multiplayer === false) return false;
  // A Connect adapter (virtual LAN, direct IP, managed server) is proof enough.
  if (isPartyAdapterSlug(game.slug)) return true;
  // Couch-mode games are local co-op on paper but play online through the party, so they get a party too.
  if (isCouchPartySlug(game.slug)) return true;
  const values = [...(game.features ?? []), ...(game.tags ?? [])];
  if (values.some((value) => /^(multiplayer|online multiplayer|online co-op|dedicated servers|matchmaking|mmo|mmorpg|pvp|cross-play|crossplay|lan support|lan)$/i.test(value.trim())) || hasServerLaunchMethod(game)) return true;
  const hasCoop = values.some((value) => /^(co-op|coop|cooperative)$/i.test(value.trim()));
  const localOnly = values.some((value) => /^(couch co-op|split-screen co-op|local co-op|local multiplayer|hotseat)$/i.test(value.trim()));
  return hasCoop && !localOnly;
}

/** Legacy metadata describes how to launch, not whether a directory exists. */
export function hasServerLaunchMethod(game: { launchMethods?: string[] } | null | undefined): boolean {
  return Boolean(game?.launchMethods?.includes("server"));
}

/**
 * True when the game is played with other people, server list or not.
 *
 * Dedicated servers and party editions establish support directly. Otherwise
 * an explicit multiplayer flag takes precedence over inferred feature tags.
 */
export function supportsMultiplayer(game: MultiplayerInput | null | undefined): boolean {
  if (!game) return false;
  if (dedicatedParty(game)) return true;
  if (hasMultiplayerEdition(game)) return true;
  if (typeof (game as { isMultiplayer?: boolean })?.isMultiplayer === "boolean") {
    return Boolean((game as { isMultiplayer?: boolean }).isMultiplayer);
  }
  if (typeof game.multiplayer === "boolean") return game.multiplayer;
  if (hasServerLaunchMethod(game)) return true;
  const labels = [...(game.features ?? []), ...(game.tags ?? [])];
  const haystack = labels.join(" | ");
  if (MULTIPLAYER_PATTERNS.some((pattern) => pattern.test(haystack))) return true;
  // Do not infer multiplayer for an explicitly solo release from the wider
  // game's party setup. Sparse records can fall back to a reviewed route.
  if (!game.slug || labels.some(label => /^single[ -]?player$/i.test(label.trim()))) return false;
  return (guidedPartySlugs.has(game.slug) && isPartyAdapterSlug(game.slug)) || isCouchPartySlug(game.slug);
}

/**
 * Install kinds the launcher cannot party.
 *
 * A browser-only handoff has no installed process. Store acquisition is
 * different: the launcher detects Steam installs and can launch located copies.
 */
const UNPARTYABLE_KINDS = new Set(["external"]);

type LauncherPartyInput = MultiplayerInput & {
  integrations?: {
    party?: { enabled?: boolean };
    multiplayer?: { adapterType?: string; client?: { inGameSteps?: string[] }; virtualLan?: { inGameSteps?: string[]; baseOnly?: boolean; requiresBroadcast?: boolean } };
  } | null;
  launcherInstall?: { enabled?: boolean; kind?: string; url?: string | null; knownExePaths?: string[]; steamAppId?: string | null; fixes?: LaunchFixes | null } | null;
  browserPlayable?: boolean;
  website?: string;
};

/**
 * True when a party can actually put people into this game from the launcher.
 *
 * Browser builds can open in the user's browser and use their own room links.
 * A store/homepage handoff alone is not proof of a playable browser build.
 */
export function supportsLauncherParty(game: LauncherPartyInput | null | undefined): boolean {
  if (!game) return false;
  if (typeof game.partyLaunchable === "boolean") return game.partyLaunchable;
  if ((game.integrations?.party ?? catalogIntegrations(game.slug)?.party)?.enabled === false) return false;
  if (!supportsMultiplayer(game)) return false;
  const install = game.launcherInstall;
  if (hasSteamPartyClients(game.slug)) return !!hasMultiplayerEdition(game);
  const lobby = game.slug && editionLobbyClients[game.slug];
  if (lobby) {
    return Boolean(install?.enabled && install.kind && game.editions?.some(ed =>
      ed.slug === lobby && editionSupportsPartyPlay(ed) && partyInstaller(ed)));
  }
  if (game.slug === "rimworld") return Boolean(install?.enabled && install.kind &&
    game.editions?.some(ed => ed.slug === "rimworld-together"));
  if (game.browserPlayable && (!install?.enabled || install.kind === "external")) {
    try {
      const url = new URL(install?.enabled ? install.url || "" : game.website || "");
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }
  if (!install?.enabled || !install.kind) return false;
  if (install.kind === "external") {
    // The original DOS release uses the installed GOG task and manual IPX.
    // A different store link or a revoked DOSBox recipe cannot launch it.
    if (game.slug === "syndicate-wars") {
      return usesGogDosBox(gogPresenceProduct(game.slug, install), install.fixes);
    }
    // PopRe hosts the lobby. Require both the locatable game and a public
    // Matchmaker handoff rather than treating the base game as a host.
    if (game.slug === "populous-the-beginning") {
      const matchmaker = editionPartyClients[game.slug];
      return install.url === "https://www.gog.com/en/game/populous_the_beginning" &&
        !!install.knownExePaths?.some(path => /(?:^|[\\/])(?:d3d)?poptb\.exe$/i.test(path)) &&
        !!game.editions?.some(ed => ed.slug === matchmaker &&
          ed.status === "active" && ed.visibility === "public" && editionSupportsPartyPlay(ed) &&
          ed.installMethod === "external_installer" &&
          ["https://www.popre.net/downloads.php", "https://www.popre.net/files/popmm.exe"]
            .includes(ed.installConfig?.external_installer?.url ?? ""));
    }
    // An external parent can be an ownership prerequisite. The edition
    // supplies the actual desktop client, e.g. Reborn or OpenRCT2.
    if (!isEditionDrivenPartyGame(game.slug) && game.editions?.some(ed => partyInstaller(ed) &&
      (game.slug === "rollercoaster-tycoon" ? ed.slug === "openrct2" :
        game.slug === "battlefield-1943" ? ed.slug === "reborn" :
        game.slug === "final-fantasy-xi" ? ed.slug === "horizon" :
        editionSupportsPartyPlay(ed)))) return true;
    // Steam store URLs use the same install/detection path as steam:// links.
    // Parse the host, rather than accepting a Steam URL embedded in another URL.
    try {
      const url = new URL(install.url || "");
      if (url.username || url.password) return false;
      if (url.protocol === "https:" && game.slug !== "f-e-a-r-platinum" && !isEditionDrivenPartyGame(game.slug)) {
        const mod = install.fixes?.sourceSdk2013Mod;
        if (typeof mod === "string" && /^[a-z][a-z0-9_]{0,47}$/.test(mod) &&
            game.slug && isPartyAdapterSlug(game.slug)) return true;
        // The launcher can locate an installed Steam game by app ID even
        // when its store page is elsewhere. Other clients need a real path.
        if (/^[1-9]\d*$/.test(install.steamAppId || "")) return true;
        if (game.slug && (isPartyAdapterSlug(game.slug) || ["star-wars-battlefront-ii-classic-2005", "league-of-legends", "valorant"].includes(game.slug)) &&
            install.knownExePaths?.some(file => /[\\/][^\\/]+\.(exe|app)$/i.test(file))) return true;
      }
      if (url.protocol === "https:" && url.hostname === "store.steampowered.com"
        && /^\/app\/\d+(?:\/|$)/.test(url.pathname)) return true;
    } catch { /* Not a store URL. */ }
    // Guided lobbies can use a located desktop client. A plain publisher link
    // still cannot establish an install or launch a player into a party.
    if (game.slug && guidedPartySlugs.has(game.slug) && isPartyAdapterSlug(game.slug) &&
        install.knownExePaths?.some(p => p.trim())) return true;
    // The same guided lobby, set up in the catalog instead of the list above:
    // Start Party on, in-game steps to follow, and a client to find.
    const cfg = catalogIntegrations(game.slug) ?? game.integrations;
    if (cfg?.party?.enabled && cfg.multiplayer?.adapterType === "official" &&
        cfg.multiplayer.client?.inGameSteps?.length &&
        install.knownExePaths?.some(p => p.trim())) return true;
    // Disc releases use Locate. Require explicit original-only TCP/IP guidance
    // before treating a bare executable name as a launchable party client.
    const lan = cfg?.multiplayer?.virtualLan;
    if (cfg?.party?.enabled && (cfg.multiplayer?.adapterType === "official" ||
        cfg.multiplayer?.adapterType === "virtual-lan") && lan?.baseOnly && lan.requiresBroadcast === false && (lan.inGameSteps?.length ?? 0) >= 2 &&
        install.knownExePaths?.some(file => /(?:^|[\\/])[a-z0-9][a-z0-9 _-]*\.exe$/i.test(file))) return true;
    // After purchase, Connect can start a detected GOG client
    // and the players still have to select the same LAN lobby.
    if (cfg?.party?.enabled && cfg.multiplayer?.adapterType === "virtual-lan" &&
        cfg.multiplayer.virtualLan?.inGameSteps?.length &&
        /^https:\/\/www\.gog\.com\/en\/game\/[\w-]+\/?$/i.test(install.url || "") &&
        install.knownExePaths?.some(file => /[\\/][^\\/]+\.exe$/i.test(file))) return true;
    // A supported couch game can stream an owned copy after Locate, regardless
    // of whether it was bought on Steam or GOG.
    if (isCouchPartySlug(game.slug) || (dedicatedParty(game) && install.knownExePaths?.length)) return true;
    // The parent links to the community sites. Parties launch a selected
    // edition's installed client (or the manually located Dogma Rising copy).
    if (game.slug === "dragons-dogma-online" && game.editions?.some(editionSupportsPartyPlay)) return true;
    if (game.slug === "stalker-anomaly") return Boolean(game.editions?.some(e => e.slug === "xrrazom-slim" && editionSupportsPartyPlay(e)));
    const client = game.slug && editionPartyClients[game.slug];
    if (client) return Boolean(game.editions?.some(e => e.slug === client && editionSupportsPartyPlay(e)
      && (client !== "opengangsters" || partyInstaller(e))));
    if (game.slug === "resident-evil" && game.editions?.some(editionSupportsPartyPlay)) return true;
    // GOG is the acquisition step; after the player installs Platinum and
    // locates FEAR.exe, PlayBound starts FEARMP.exe for a LAN party.
    if (
      game.slug === "f-e-a-r-platinum" &&
      /^https:\/\/www\.gog\.com\/en\/game\/fear_platinum\/?$/i.test(install.url || "") &&
      install.knownExePaths?.some((file) => /(?:^|[\\/])fear\.exe$/i.test(file))
    ) return true;
    if (install.url?.startsWith("steam://")) return true;
    // The Galaxy shortcut only opens the store. Require the matching
    // Battlegrounds game binary before offering this DirectPlay path.
    if (game.slug === "star-wars-galactic-battlegrounds-saga" &&
        /^goggalaxy:\/\/openGameView\/1421404646$/i.test(install.url || "") &&
        install.knownExePaths?.some(file => /(?:^|[\\/])battlegrounds(?:_x1)?\.exe$/i.test(file))) return true;
    // GOG Galaxy is only the acquisition step for these ROMs. Once owned,
    // PlayBound locates the ZIP and runs RetroArch netplay for the party.
    return Boolean(
      /^goggalaxy:\/\/openGameView\/\d+$/i.test(install.url || "") &&
      install.knownExePaths?.some((file) => /\.zip$/i.test(file))
    );
  }
  return !UNPARTYABLE_KINDS.has(String(install.kind));
}

export type EditionMultiplayerInput = {
  gameSlug?: string;
  status?: string;
  visibility?: string;
  installMethod?: string;
  installConfig?: EditionInstallConfig;
  slug?: string;
  features?: string[];
  tags?: string[];
  type?: string;
  name?: string;
  shortDescription?: string;
  description?: string;
};

function partyInstaller(ed: EditionMultiplayerInput) {
  if (ed.status !== "active" || ed.visibility !== "public" || ed.installMethod !== "playbound_installer") return false;
  const li = ed.installConfig?.playbound_installer;
  if (!li?.kind || desktopRecipeVerdict(li, "windows")?.status !== "live") return false;
  const repo = /^[\w.-]+\/[\w.-]+$/.test(li.repo || "");
  if (/^github-(zip|installer|jar|release)$/.test(li.kind)) return repo;
  if (/^locate-then-(zip|nsis)$/.test(li.kind)) {
    const url = li.kind === "locate-then-zip" ? li.overlayUrl || li.url : li.url;
    if (!url) return repo;
    try {
      const file = new URL(url);
      return file.protocol === "https:" && !file.username && !file.password &&
        desktopRecipeVerdict({kind:"direct-zip",url}, "windows")?.status === "live";
    } catch { return false; }
  }
  return /^(direct-(zip|7z|installer|exe)|itch-zip)$/.test(li.kind);
}

/**
 * True when an edition is suitable for multiplayer party play.
 * Excludes strictly singleplayer editions (e.g. speedrunning or vanilla SP ports).
 */
export function editionSupportsMultiplayer(
  edition: EditionMultiplayerInput | null | undefined,
  parentGame?: MultiplayerInput | null
): boolean {
  if (!edition) return false;
  const feat = (edition.features || []).map((f) => f.toLowerCase());
  const tags = (edition.tags || []).map((t) => t.toLowerCase());
  const haystack = [...feat, ...tags].join(" | ");

  if (MULTIPLAYER_PATTERNS.some((pattern) => pattern.test(haystack))) {
    return true;
  }
  if (edition.type === "private") return true;

  // If features list explicitly contains singleplayer and lacks any multiplayer keyword, it is SP-only
  if (feat.length > 0 && feat.some((f) => f.includes("singleplayer"))) {
    return false;
  }

  // Fallback to searching name, shortDescription, and description for multiplayer keywords
  const descHaystack = `${edition.name || ""} ${edition.shortDescription || ""} ${edition.description || ""}`;
  if (MULTIPLAYER_PATTERNS.some((pattern) => pattern.test(descHaystack))) {
    return true;
  }

  // If parent game is multiplayer and this edition has not marked itself SP-only
  if (parentGame && supportsMultiplayer(parentGame)) {
    return true;
  }

  return false;
}

/**
 * Stricter than editionSupportsMultiplayer — for party install pickers.
 *
 * Deathmatch on a GZDoom singleplayer edition must not put that build in the
 * party picker: PlayBound parties need a client/server edition (Zandronum), not
 * an SP port that merely lists deathmatch as a game mode. Aligns with
 * setPartyGame, which only auto-picks editions tagged Multiplayer.
 */
export function editionSupportsPartyPlay(
  edition: EditionMultiplayerInput | null | undefined
): boolean {
  if (!edition) return false;
  if (edition.gameSlug && !matchesPartyClient(edition.gameSlug, edition)) return false;
  const feat = (edition.features || []).map((f) => f.toLowerCase());
  if (feat.some((f) => /multi[-\s]?player/.test(f))) return true;
  // Private-server editions are party-shaped even without the feature tag.
  if (edition.type === "private") return true;
  return false;
}

/**
 * True when a game or any of its editions is suitable for starting a party from the library.
 */
export function gameSupportsParty(
  game: MultiplayerInput | null | undefined,
  editions?: EditionMultiplayerInput[] | null
): boolean {
  if (!game) return false;
  if (typeof game.partyLaunchable === "boolean") return game.partyLaunchable;
  if (supportsMultiplayer(game) || (editions && dedicatedParty({ ...game, editions }))) return true;
  if (Array.isArray(editions) && editions.some((ed) => editionSupportsMultiplayer(ed, game))) {
    return true;
  }
  return false;
}
