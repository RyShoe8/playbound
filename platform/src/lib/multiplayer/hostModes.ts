import { forgeGames, hostGames, machineId } from "../dedicatedHosting/hostGames";
/**
 * Where a party's game server runs: a public dedicated server from the live
 * list, the PlayBound VPS, or the host's own PC.
 *
 * This is the one place Connect answers that question, for the site, the
 * launcher API and the admin views alike.
 *
 * ── Why self-hosting is safe by default ──────────────────────────────────
 * Hosting on a home connection normally founders on NAT: the host's router
 * will not accept inbound traffic, and automatic port mapping is not always
 * available (probing a real home network during this work found neither UPnP
 * nor NAT-PMP). Connect already solves that a different way — it puts the
 * party on one overlay segment, so every member shares an L2 network and the
 * host is directly addressable with no port forwarding at all. That is the
 * same mechanism virtual-lan games have always used, and it is live in
 * production.
 *
 * So reachability inside a party is a solved problem, and self-hosting is a
 * reasonable default: lower latency, and the host keeps control of the room.
 * Port mapping stays as a second path for reaching a self-hosted room from
 * *outside* the party — a public lobby — where the overlay does not apply.
 *
 * ── Where the data comes from ────────────────────────────────────────────
 * Nothing here is hand-copied per game. Port and protocol, needed only for the
 * public-lobby path, are read from HOSTABLE_GAMES, already the authority on
 * what a game listens on. Adding a game there gives it self-hosting for free.
 */

import { catalogIntegrationEntries, catalogIntegrations } from "@/lib/integrations/overlay";
import { HOSTABLE_GAMES, getPartyHostableGame, isHostableGame } from "@/lib/gameHost/catalog";
import { hasServerBrowser } from "@/lib/servers/browserGames";
import { supportsPulseSelection } from "@/lib/servers/pulseCoverage";
import {
  getMultiplayerAdapter,
  hasLanClient,
  usesEditionLobby,
  MULTIPLAYER_ADAPTERS,
  type PartyHostMode,
  type SelfHostConfig,
} from "./adapters";

export type { PartyHostMode };

/**
 * Games whose *client* can host, where that is not already obvious.
 *
 * Only `managed-server` games need to be listed. For them a dedicated server
 * is frequently a separate binary, so "the client can host too" has to be
 * seen to be believed — Warzone 2100 is here because its adapter note records
 * exactly that ("Native IP hosting and automated VPS dedicated server").
 *
 * `direct-ip` and `virtual-lan` games are deliberately absent: peer hosting is
 * the only way those games work at all, so their client hosting is not a
 * claim, it is the existing behaviour.
 */
const CLIENT_HOSTING_VERIFIED: ReadonlySet<string> = new Set<string>([
  /*
   * Each entry records what established that this game's client can host.
   * Anything without evidence stays out — listUnverifiedClientHosting() is
   * what tracks the rest.
   */

  // Adapter note: "Native IP hosting and automated VPS dedicated server."
  "warzone-2100",

  /*
   * Our own launcher/services/openraNat.js exists for no other reason than to
   * open the inbound port an OpenRA *client* needs in order to host. Hosting
   * from the client is a thing this codebase already supports.
   */
  "openra",

  // Esc in-game -> "host game" starts a listen server on 6567, the port we
  // already have on file. https://mindustry.fandom.com/wiki/Multiplayer
  "mindustry",

  // Online -> Local Networking -> Create Server, default port 2759, matching
  // ours. https://github.com/supertuxkart/stk-code/blob/master/NETWORKING.md
  "supertuxkart",

  // The LAN screen offers joining a server or starting one.
  // https://www.hedgewars.org/wiki/Network_Game_Guide
  "hedgewars",

  /*
   * Qualified: every BZFlag game runs on bzfs, but the client can start it
   * ("either be run manually or started from within the game"), and bzfs ships
   * with the game. If a player turns out not to have it, hosting fails at the
   * game rather than anywhere in PlayBound.
   * https://wiki.bzflag.org/Creating_a_server
   */
  "bzflag",

  /*
   * The four below were confirmed in the client by hand, which is the standard
   * this list is meant to hold to.
   */

  // Create a world others connect to, with an announce option.
  "luanti",

  // Client can create a multiplayer server.
  "xonotic",

  // Start a multiplayer game, with local / invite-only / public visibility.
  "openttd",

  /*
   * The catalog slug, `0ad`, not the `0-ad` spelling HOSTABLE_GAMES uses. This
   * said "0-ad" and so never matched the live game: 0 A.D. was offered only
   * the dedicated mode despite its client hosting fine. canSelfHost now
   * resolves through the adapter's canonical slug so either spelling works,
   * but the entry names the real one.
   */
  "0ad",

  /*
   * Same idTech/Quake lineage as Xonotic, which was confirmed by hand: the
   * client starts a listen server from its own multiplayer menu. Enabled on
   * that basis rather than a separate test for each.
   */
  "openarena",
  "wolfenstein-enemy-territory",

  // Starting a new game brings up a server other players join — the client is
  // the host, which is exactly what this list is for.
  "freeciv",

  // The client offers "Host Networked Game" alongside starting a local one.
  "triplea",

  // In-game LAN / server host in client menus, plus bundled teeworlds_srv / DDNet-Server.
  "teeworlds",
]);

/**
 * Games with no networking, where the party plays on one machine.
 *
 * Streets of Rage Remake is the clearest case: a 2011 Bennu game whose two
 * players share a keyboard and two pads. Its manual describes Battle, Survival
 * and Volleyball as local modes and mentions no network anywhere, so there is
 * nothing for a public server, a self-hosted room or a virtual LAN to reach —
 * hostModeOptions returned an empty list and a party could do nothing with it.
 *
 * Couch mode is what serves these: the host runs the game and everyone else
 * sends input over WebRTC, arriving as virtual Xbox pads on the host's PC. The
 * game only ever sees local controllers, which is exactly what it wants.
 *
 * Listed rather than derived, matching CLIENT_HOSTING_VERIFIED above. Note the
 * catalog's "Couch Co-Op" feature is not the test: it says a game has local
 * co-op, not that local is all it has. BombSquad and OpenTyrian 2000 carry it
 * and are online games — findHostModeConfigProblems rejects both if they are
 * added back here.
 */
import { LOCAL_COUCH_GAMES, ONLINE_COUCH_GAMES } from "./couchGames";

/**
 * Every couch-only game, for labelling a picker before a game is chosen.
 *
 * The party payload carries this because neither client can import the adapter
 * registry — the same reason hostModes is resolved server-side. Without it a
 * leader only finds out a game is couch-only after committing the party to it.
 */
export function couchOnlyGameSlugs(): string[] {
  return [...new Set([...LOCAL_COUCH_GAMES, ...catalogCouchSlugs("local")])].sort();
}

function catalogCouchSlugs(mode: "local" | "online"): string[] {
  return catalogIntegrationEntries().filter(([, cfg]) => cfg.couch?.mode === mode).map(([slug]) => slug);
}

/** All games offered in the Couch party filter, including games with online modes. */
export function couchCapableGameSlugs(): string[] {
  return [...new Set([...LOCAL_COUCH_GAMES, ...ONLINE_COUCH_GAMES, ...catalogCouchSlugs("local"), ...catalogCouchSlugs("online")])].sort();
}

/** True when this game supports a shared-screen party session. */
export function canUseCouch(gameSlug: string): boolean {
  const adapter = getMultiplayerAdapter(gameSlug);
  if (catalogIntegrations(gameSlug)?.couch || catalogIntegrations(adapter.gameSlug)?.couch) return true;
  return LOCAL_COUCH_GAMES.has(adapter.gameSlug) || LOCAL_COUCH_GAMES.has(gameSlug)
    || ONLINE_COUCH_GAMES.has(adapter.gameSlug) || ONLINE_COUCH_GAMES.has(gameSlug);
}

export interface HostModeOption {
  mode: PartyHostMode | "native";
  available: boolean;
  label: string;
  hint: string;
}

/** True when the game's own networking is peer-hosted to begin with. */
function isPeerHostedGame(gameSlug: string): boolean {
  const type = getMultiplayerAdapter(gameSlug).adapterType;
  return type === "direct-ip" || type === "virtual-lan";
}

/**
 * Can a player host this game on their own machine?
 *
 * Three ways to qualify, in descending order of certainty:
 *   1. The adapter says so outright.
 *   2. The game is peer-hosted anyway, so hosting is how it already works.
 *   3. It is a managed-server game whose client hosting has been verified.
 */
export function canSelfHost(gameSlug: string): boolean {
  const adapter = getMultiplayerAdapter(gameSlug);
  if (adapter.selfHost) return adapter.selfHost.verified;
  if (adapter.adapterType === "official" && adapter.virtualLan?.inGameSteps?.length) return true;
  if (isPeerHostedGame(gameSlug)) return true;
  /*
   * Checked against the adapter's canonical slug as well as the caller's, so
   * an alias spelling reads the same entry. Without this, `0ad` and `0-ad`
   * disagreed about whether the same game could be client-hosted.
   */
  const catalogVerified = catalogIntegrations(gameSlug)?.clientHosting ?? catalogIntegrations(adapter.gameSlug)?.clientHosting;
  if (catalogVerified) return catalogVerified.verified;
  return CLIENT_HOSTING_VERIFIED.has(adapter.gameSlug) || CLIENT_HOSTING_VERIFIED.has(gameSlug);
}

/**
 * Port/protocol for reaching a self-hosted room from outside the party.
 *
 * Null is not a failure. Party members reach the host over the overlay, which
 * needs no mapping — this is only consulted for the public-lobby path, and a
 * game with no port on file simply does not get one.
 */
export function publicLobbyPortFor(gameSlug: string): Pick<SelfHostConfig, "port" | "protocol"> | null {
  const adapter = getMultiplayerAdapter(gameSlug);
  const declared = adapter.selfHost;
  if (declared?.port) return { port: declared.port, protocol: declared.protocol };
  if (adapter.virtualLan?.hostPort) {
    return { port: adapter.virtualLan.hostPort, protocol: adapter.protocol === "tcp" ? "tcp" : "udp" };
  }
  if (adapter.host?.port && adapter.host.protocol) {
    return { port: adapter.host.port, protocol: adapter.host.protocol };
  }
  const hostable = HOSTABLE_GAMES[gameSlug];
  if (!hostable) return null;
  return { port: hostable.defaultPort, protocol: hostable.protocol };
}

export function canUseDedicated(gameSlug: string, editionSlug?: string | null): boolean {
  return Boolean(getPartyHostableGame(gameSlug, editionSlug));
}

/**
 * True when the game has a live public dedicated-server list the party can
 * pick from. Steam-concurrent-only titles are not a list of servers.
 */
export function canUsePublicServer(gameSlug: string): boolean {
  const adapter = getMultiplayerAdapter(gameSlug);
  return hasServerBrowser(gameSlug) || hasServerBrowser(adapter.gameSlug);
}

/**
 * Every host mode a game supports.
 *
 * Empty means the game has no PlayBound-run multiplayer, and callers should
 * show no picker at all. Public is listed first when it exists — joining a
 * community server is the usual choice; hosting locally or on PlayBound is
 * the alternative.
 */
export function hostModesFor(gameSlug: string, editionSlug?: string | null): PartyHostMode[] {
  if (usesEditionLobby(gameSlug, editionSlug)) return [];
  if (gameSlug === "syndicate-wars" && editionSlug && !["official", "base"].includes(editionSlug)) return [];
  if(gameSlug==="star-wars-jedi-knight-ii" && editionSlug && !["base","official","jk2mv"].includes(editionSlug))return [];
  // Original speaks Quake II's 1997 protocol. The parent adapter describes
  // Enhanced's own online rooms, which this client cannot join.
  if (gameSlug === "battlefield-1943") return editionSlug === "reborn" ? ["dedicated"] : [];
  if (gameSlug === "rollercoaster-tycoon" && editionSlug !== "openrct2") return [];
  if (gameSlug === "quake-ii-enhanced" && editionSlug === "original") return ["dedicated"];
  if (gameSlug === "stalker-anomaly") return editionSlug === "xrrazom-slim" ? ["self"] : [];
  if (gameSlug === "star-wars-dark-forces-remaster") return editionSlug === "co-op-edition" ? ["self"] : [];
  if (gameSlug === "rimworld" && editionSlug !== "rimworld-together") return [];
  // The Deus Ex adapter describes HX. Vanilla and GMDX do not have that
  // network protocol, even though they share the parent catalog slug.
  if (gameSlug === "deus-ex-goty-edition" && editionSlug !== "hx-coop" && editionSlug !== "playbound-hx-coop") return [];
  const modes: PartyHostMode[] = [];
  if (canUsePublicServer(gameSlug)) modes.push("public");
  if (canSelfHost(gameSlug) && hasLanClient(gameSlug, editionSlug)) modes.push("self");
  if (canUseCouch(gameSlug)) modes.push("couch");
  if (canUseDedicated(gameSlug, editionSlug)) modes.push("dedicated");
  // Public PlayBound rooms can be joined without a third-party directory.
  // Preserve the default for existing parties and hosted worlds.
  if (!modes.includes("public") && supportsPulseSelection(gameSlug, editionSlug)) modes.push("public");
  return modes;
}

/**
 * The mode to preselect: a public dedicated server when the game has a list,
 * otherwise a PlayBound VPS room, otherwise the leader's own PC.
 *
 * Legacy parties with a live VPS room and a null hostMode are resolved through
 * `resolvedHostMode` so they do not silently switch to public.
 */
export function defaultHostMode(gameSlug: string, editionSlug?: string | null): PartyHostMode | null {
  // A party with no hosting override uses the game's own online multiplayer.
  if (["double-dragon-trilogy", "ballisticng", "blastlane-racers"].includes(gameSlug)) return null;
  const modes = hostModesFor(gameSlug, editionSlug);
  // Open Fortress has a dedicated build and only edition-specific hosted
  // rooms. Keep public joins available, without defaulting to stock TF2.
  if (gameSlug === "team-fortress-2" && editionSlug === "open-fortress" && modes.includes("dedicated")) return "dedicated";
  if (modes.includes("public") && canUsePublicServer(gameSlug)) return "public";
  if (modes.includes("dedicated")) return "dedicated";
  const adapter = getMultiplayerAdapter(gameSlug);
  // An original-only address route needs the overlay on the first invitation.
  // Optional LAN on a game with a native online lobby still defaults to that lobby.
  if (adapter.virtualLan?.baseOnly && modes.includes("self")) return "self";
  if (adapter.adapterType === "official" && adapter.virtualLan?.inGameSteps?.length) return null;
  if (modes.includes("self")) return "self";
  // Preserve native lobbies unless the host explicitly chose streaming.
  if ((ONLINE_COUCH_GAMES.has(gameSlug) || catalogIntegrations(gameSlug)?.couch?.mode === "online")
    && gameSlug !== "stardew-valley") return null;
  return modes[0] ?? null;
}

/**
 * Where this party actually plays, including the pre-hostMode documents that
 * stored null and meant "use the game's default".
 *
 * A live VPS room (`hosted.roomId`) pins the read to dedicated even if the
 * default has since moved to public — otherwise an in-progress OpenRA night
 * would lose its address the moment this shipped.
 */
export function resolvedHostMode(
  gameSlug: string,
  hostMode: PartyHostMode | string | null | undefined,
  hosted?: { roomId?: string | null } | null,
  editionSlug?: string | null
): PartyHostMode | null {
  // Older parties can carry over the original client's LAN selection.
  if (usesEditionLobby(gameSlug, editionSlug)) return hosted?.roomId ? "dedicated" : null;
  if (
    hostMode === "public" ||
    hostMode === "self" ||
    hostMode === "couch" ||
    hostMode === "dedicated"
  ) {
    return hostMode;
  }
  if (hosted?.roomId) return "dedicated";
  return defaultHostMode(gameSlug, editionSlug);
}

/** A verified machine can supply its address even without a public server browser. */
export function canJoinMachineServer(gameSlug: string, editionSlug?: string | null) {
  if (usesEditionLobby(gameSlug, editionSlug)) return false;
  const key = machineId(editionSlug ? gameSlug + ":" + editionSlug : gameSlug);
  // Optional private runtimes are edition-specific and require a fresh
  // machine job. Relay-only titles have no public address to share.
  if (Object.hasOwn(hostGames, key)) {
    const spec = hostGames[key as keyof typeof hostGames];
    if ("access" in spec && !spec.access.length) return false;
  }
  if (Object.hasOwn(forgeGames, key)) return forgeGames[key as keyof typeof forgeGames].access.length > 0;
  if (isValidHostMode(gameSlug, "public", editionSlug)) return true;
  // Owner-downloaded Steam servers are joined by address inside the game.
  if (Object.hasOwn(hostGames, key) && "steam" in hostGames[key as keyof typeof hostGames]) return true;
  // OpenRCT2's native join command is specific to this edition.
  if (key === "rollercoaster-tycoon:openrct2") return true;
  // Hurry Curry accepts a WebSocket address in its Connect dialog only.
  if (["hurry-curry", "factorio", "terraria", "battlefield-1943:reborn", "openspades", "rimworld:rimworld-together"].includes(key)) return getMultiplayerAdapter(gameSlug).client?.inGameJoinPrompt === true;
  if (!["space-station-14", "sonic-robo-blast-2-kart", "morrowind", "veloren", "unvanquished", "red-eclipse", "xonotic", "flightgear", "hypersomnia", "bzflag", "assaultcube", "ysoccer", "openhv", "earth-2140-trilogy:opene2140"].includes(key)) return false;
  const args = getMultiplayerAdapter(gameSlug).client?.launchArguments?.join(" ") ?? "";
  return args.includes("{host}") && args.includes("{port}");
}

/** Is this a mode the game actually supports? Guards untrusted input. */
export function isValidHostMode(gameSlug: string, mode: unknown, editionSlug?: string | null): mode is PartyHostMode {
  return typeof mode === "string" && hostModesFor(gameSlug, editionSlug).includes(mode as PartyHostMode);
}

/** What the party doc stores about its couch session. */
export type PartyCouchFields = {
  status?: "none" | "pending" | "ready" | "failed" | null;
  joinCode?: string | null;
  joinUrl?: string | null;
  error?: string | null;
};

/**
 * What the launcher and the party window need to show for a couch party.
 *
 * `enabled` is the flag that changes the UI: with it set there is no address to
 * join and no Join Game for anyone but the leader, so members are shown the
 * controller link instead. Mirrors lanPayloadFromDoc, which does the same job
 * for overlay games.
 */
export function couchPayloadFromDoc(
  gameSlug: string,
  hostMode: string | null,
  couch?: PartyCouchFields | null
) {
  const resolved = hostMode || defaultHostMode(gameSlug);
  if (resolved !== "couch" || !canUseCouch(gameSlug)) {
    return {
      enabled: false,
      status: "none" as const,
      joinCode: null,
      joinUrl: null,
      error: null,
    };
  }
  return {
    enabled: true,
    status: couch?.status || ("none" as const),
    joinCode: couch?.joinCode || null,
    joinUrl: couch?.joinUrl || null,
    error: couch?.error || null,
  };
}

/** Picker options, in display order, with copy explaining the tradeoff. */
export function hostModeOptions(gameSlug: string, editionSlug?: string | null): HostModeOption[] {
  const availableModes = new Set(hostModesFor(gameSlug, editionSlug));
  const couchHint: Record<string, string> = {
    "the-lords-game": "Choose Hotseat and take turns on one shared map. On the host PC, use Steam Input to map the guest pad to mouse movement and clicks. Everyone can see each turn.",
    "samurai-shodown-iv-amakusas-revenge": "Start the arcade game on the host. Have your guest join the stream as player two, then press Start on their controller to challenge you.",
    "the-last-blade-2": "Choose local versus on the host. Your guest joins the stream with the second controller.",
    "the-king-of-fighters-97-global-match": "Open local versus and let your guest join the stream as player two. Pick your teams on the host’s screen.",
    trackmania: "Use Local and choose Hotseat to take turns or Split Screen for simultaneous racing. Check that the host account has access to the mode.",
    "heroes-of-might-and-magic-3-complete": "Start a Hot Seat game. Assign each person a human color and take turns on the host’s screen. Everyone can see the current player’s map.",
    "flatout-2": "Choose Party Mode for turn-based stunt events on one screen. Regular races use separate copies.",
    "parking-garage-rally-circuit": "Choose local split screen with two to four controllers. Use an online lobby for up to eight drivers.",
    "formula-max": "Use local multiplayer. Have each driver select their machine with a separate pad. Up to four can race together.",
    "offroad-recomp": "Open Options > Players to assign a pad to each driver. Use up to three for arcade, two for SNES or four for NES.",
    carnage3d: "On the host, copy gamedata/config/inputs.json.default to inputs.json and assign the pads. Launch the desktop game with -numplayers 2 for split screen, or use 3 or 4 for more players.",
    "sensible-world-of-soccer": "Choose a friendly match and assign a different control device to each team. In DOSBox check both joysticks before kick-off.",
    supertux: "Use SuperTux 0.7 or later. Configure a controller for each additional player and start local multiplayer on the host.",
    "smith-and-winston": "Start local co-op on the host with a controller for the second player.",
    "zombies-ate-my-neighbors-and-ghoul-patrol": "Select two-player mode in the chosen game and connect the second controller before starting.",
    "panzer-marshal": "Open a standalone scenario. Turn AI off for both sides and take turns on the host’s screen. The campaign is single-player.",
    poolsim: "Choose Pass & Play on the host’s device and take turns shooting. For separate tables and devices, use an online invitation instead.",
    "ark-survival-ascended": "Start a local world with two controllers connected. Press Start on the second pad to join in split screen. For separate copies, use a server instead.",
  };
  const credentialHint: Record<string, string> = {
    unturned: "Internet hosting requires a Steam game-server login token for this server. The admin smoke test can run without one, but players cannot join that LAN test over the Internet.",
    "dont-starve-together": "Requires a private Klei cluster token for this room before it can start.",
    trackmania: "Requires a dedicated-server account for this room before it can start.",
  };
  return [
    {
      mode: "native" as const,
      available: (availableModes.has("couch") || availableModes.has("self")) && defaultHostMode(gameSlug, editionSlug) === null,
      label: "In-game lobby",
      hint: "Launch your own copies and join through the game.",
    },
    {
      mode: "public" as const,
      available: availableModes.has("public"),
      label: "Public server",
      hint: "Pick a server from the list. You’ll play alongside the people already there.",
    },
    {
      mode: "self" as const,
      available: availableModes.has("self"),
      label: "My computer",
      hint: "Your computer hosts the game. Friends join through PlayBound Connect. When you quit, the room closes.",
    },
    {
      mode: "couch" as const,
      available: availableModes.has("couch"),
      label: "Stream local play",
      hint: couchHint[gameSlug] || "Run the game on your computer and share the link. Friends see your screen and can play with a keyboard and mouse or a controller.",
    },
    {
      mode: "dedicated" as const,
      available: availableModes.has("dedicated"),
      label: "PlayBound server",
      hint: credentialHint[gameSlug] || "We run the game for you. Nobody needs to leave their computer on to host.",
    },
  ].filter((option) => option.available);
}

export interface HostModeConfigProblem {
  gameSlug: string;
  problem: string;
}

/**
 * Catch adapters that resolve to no multiplayer at all.
 *
 * A game typed `managed-server` promises a dedicated server on the VPS. If it
 * is not in HOSTABLE_GAMES there is no such server, and because
 * `managed-server` is also not peer-hosted, canSelfHost() says no too — so
 * hostModesFor() returns nothing and the game silently has no PlayBound
 * multiplayer whatsoever. Nothing surfaces that: the party UI just shows no
 * picker, which looks identical to a single-player game.
 *
 * Both GoldenEye: Source and Mr. Boom sat in that state, Mr. Boom while its
 * own notes field said outright that no dedicated server existed. This is the
 * check that would have caught them, and it is asserted in the test suite so
 * a new adapter cannot reintroduce the shape.
 *
 * Deliberately not a runtime throw. A misconfigured adapter should fail the
 * build, not take down a request path at 3am for a game nobody is playing.
 */
export function findHostModeConfigProblems(): HostModeConfigProblem[] {
  const problems: HostModeConfigProblem[] = [];

  for (const adapter of Object.values(MULTIPLAYER_ADAPTERS)) {
    const slug = adapter.gameSlug;

    if (adapter.adapterType === "managed-server" && !isHostableGame(slug)) {
      problems.push({
        gameSlug: slug,
        problem:
          "typed managed-server but absent from HOSTABLE_GAMES, so it has no dedicated server and " +
          "cannot self-host either — it resolves to no multiplayer at all. Add it to HOSTABLE_GAMES, " +
          "or retype it (direct-ip when the client hosts, official when PlayBound does not run it).",
      });
      continue;
    }

    /*
     * A declared selfHost that is turned off is fine and expected — that is
     * how a game waits for its host-and-join test. A declared selfHost with
     * no port is not: nothing can be mapped for a public lobby, and the
     * missing field is invisible until someone tries to host one.
     */
    if (adapter.selfHost?.verified && !adapter.selfHost.port) {
      problems.push({
        gameSlug: slug,
        problem: "declares a verified selfHost with no port, so a public lobby cannot be mapped.",
      });
    }
  }

  /*
   * The reverse direction: a game the VPS is configured to run, which claims
   * PlayBound does not run its multiplayer. One of the two is wrong.
   */
  for (const hostable of Object.values(HOSTABLE_GAMES)) {
    const adapter = MULTIPLAYER_ADAPTERS[hostable.slug];
    if (adapter && adapter.adapterType === "official") {
      problems.push({
        gameSlug: hostable.slug,
        problem: "is in HOSTABLE_GAMES but typed `official`, which says PlayBound does not run its multiplayer.",
      });
    }
  }

  /*
   * Couch mode is the answer for a game with no networking. If one of these
   * also has a server browser or a verified selfHost, then it does have online
   * play and the picker would offer a phone-controller session next to it —
   * two very different things under one list.
   */
  for (const slug of LOCAL_COUCH_GAMES) {
    const others = hostModesFor(slug).filter((m) => m !== "couch");
    if (others.length > 0) {
      problems.push({
        gameSlug: slug,
        problem: `is listed as couch-only but also supports ${others.join(", ")}. Remove it from LOCAL_COUCH_GAMES, or drop whichever online capability it does not really have.`,
      });
    }
  }

  return problems;
}
