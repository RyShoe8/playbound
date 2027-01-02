/**
 * Client-side connect syntax for the games PlayBound hosts dedicated servers
 * for. The server half of this lives in platform/game-host/recipes.js — keep
 * the slugs in sync with it and with platform/src/lib/gameHost/catalog.ts.
 *
 * Why this exists rather than relying on the catalog's `launcherInstall.connectArgs`:
 *
 *   1. The launcher stores connectArgs into the local install record when a
 *      game is installed, and prefers that copy. A catalog correction therefore
 *      would not reach anyone who already installed the game.
 *   2. Connect syntax is a property of the client build the launcher installs,
 *      not curated catalog content, and it has to be right or "Join Game" on a
 *      party silently drops the player at the game's main menu.
 *
 * So for these slugs the launcher is authoritative. Everything else still takes
 * its connectArgs from the install record or the catalog, unchanged.
 */

/**
 * `null` means the client has no command-line join: the player has to enter the
 * address in-game. Those are listed deliberately so callers can tell "we do not
 * support this" apart from "we have not got to it yet", and show the address.
 */
/*
 * Edition slug -> the mod id that edition's package actually ships.
 *
 * These are standalone OpenRA portables, and each one contains exactly one
 * playable mod — not the stock ra/cnc/d2k set. The id is the folder name under
 * mods/ in the upstream repo, so it is a property of the build, not a label we
 * are free to choose:
 *
 *   combined-arms     Inq8/CAmod                      -> mods/ca
 *   tiberian-dawn-hd  OpenRA/TiberianDawnHD           -> mods/cnc
 *   ra2               MustaphaTR/Romanovs-Vengeance   -> mods/rv
 *
 * Getting this wrong is not a silent no-op. The engine starts, paints its
 * title/loading screen, fails to resolve the named mod, and dies — which is
 * indistinguishable from a crash to the player.
 */
const OPENRA_EDITION_MODS = {
  official: "ra",
  "combined-arms": "ca",
  "tiberian-dawn-hd": "cnc",
  "crystallized-nexus": "cn",
  // "ra2" is PlayBound's slug for Romanov's Vengeance. There is no mod called
  // "ra2" in that package; naming one crashes it at the title screen.
  ra2: "rv",
};

function openRaModName(editionSlug) {
  const raw = String(editionSlug || "").toLowerCase();
  // An exact edition match is authoritative — the substring rules below are
  // only a guess for slugs this table has not caught up with yet.
  if (Object.prototype.hasOwnProperty.call(OPENRA_EDITION_MODS, raw)) {
    return OPENRA_EDITION_MODS[raw];
  }
  // OpenE2140 before dune/ra fallthrough — portable only has mod e2140.
  if (raw.includes("e2140") || raw.includes("opene2140") || raw.includes("earth-2140")) {
    return "e2140";
  }
  if (raw.includes("cnc") || raw.includes("tiberian") || raw === "td") return "cnc";
  if (raw.includes("d2k") || raw.includes("dune")) return "d2k";
  // Bare "ca" must be the whole slug: as a substring it swallows unrelated
  // names (arcade, cabal, scavengers) and sends them to the wrong mod.
  if (raw.includes("combined") || raw === "ca" || raw.includes("camod")) return "ca";
  if (raw.includes("openhv") || raw === "hv") return "hv";
  return "ra";
}

const CLIENT_CONNECT_ARGS = {
  "arma-cold-war-assault-remastered": ["--connect", "{host}", "--connect-port", "{port}"],
  // Co-op Edition of The Force Engine. --coop-ready-as names the player and
  // marks them ready, which the dedicated server needs to start the mission.
  "star-wars-dark-forces-remaster": ["-gDark", "--coop-join", "{host}:{port}", "--coop-ready-as", "{shortName}"],
  // F.E.A.R. Platinum launches FEARMP.exe for parties; its Direct IP shortcut
  // takes +join followed by host:port. The leader opens the LAN host in-game.
  "f-e-a-r-platinum": ["+join", "{host}:{port}"],
  // OpenRA reads Launch.Connect from its settings-style argv along with Game.Mod.
  // Without Game.Mod={mod}, OpenRA starts in modchooser or whatever mod was last open
  // and the handshake fails with "Server is running an incompatible mod".
  openra: ["Game.Mod={mod}", "Launch.Connect={host}:{port}"],
  // OpenHV is the same engine under a different mod, and its own spawn
  // recipe passes Game.Mod=hv. Without an entry here a room PlayBound
  // provisions had no client join at all: the catalog record carries no
  // connectArgs for it either.
  openhv: ["Game.Mod=hv", "Launch.Connect={host}:{port}"],
  // OpenE2140 portable — Game.Mod must be e2140, never ra.
  "earth-2140-trilogy": ["Game.Mod=e2140", "Launch.Connect={host}:{port}"],
  // The client takes console commands as argv, quoted as one token.
  /*
   * Verified against src/cmd_line_params.h in the Hypersomnia source: the parser
   * has a single `--connect` case that consumes the next argument, so this is
   * two argv entries and not one quoted string. Teeworlds below is the opposite
   * shape — a quoted console command — which is exactly the kind of difference
   * this file exists to record.
   */
  hypersomnia: ["--connect", "{host}:{port}"],
  // SRB2Kart's -connect parameter takes host:port as the next argument.
  "sonic-robo-blast-2-kart": ["-connect", "{host}:{port}"],
  openrct2: ["join", "{host}", "--port", "{port}"],
  "tf2-classified": ["+connect", "{host}:{port}"],
  teeworlds: ['"connect {host}:{port}"'],
  ddnet: ['"connect {host}:{port}"'],
  /*
   * BombSquad prompts for the address in-game — its adapter row specifies
   * inGameJoinPrompt. Declared null so the launcher knows there is no CLI join
   * and copies the server address to the clipboard.
   */
  bombsquad: null,
  // Everything after the bare dashes goes to the game, which opens an address.
  "hurry-curry": ["--", "{ws}://{host}:{port}"],
  openspades: null,
  "warzone-2100": null,
  hurrycurry: ["--", "{ws}://{host}:{port}"],
  /*
   * AssaultCube's client accepts an assaultcube:// URL which main.cpp turns
   * into CubeScript `connect host port` after auth (default UDP 28763).
   */
  assaultcube: ["assaultcube://{host}:{port}"],
  /*
   * id Tech 3, so the join is the Quake 3 one — which the adapter row has
   * always declared. It simply never reached this file, and the catalog
   * record carries no connectArgs either, so a provisioned room could only
   * be joined by pasting the address in by hand.
   */
  "medal-of-honor-allied-assault": ["+connect", "{host}:{port}"],
  openttd: ["-n", "{host}:{port}"],
  // UE3 takes the address as its first argument.
  // https://wiki.totemarts.games/wiki/Command_Line
  firestorm: ["{host}:{port}"],
  luanti: ["--go", "--address", "{host}", "--port", "{port}"],
  // Without --autoconnect the GTK client only pre-fills the connect dialog
  // (or ignores the address on the start screen) and both players sit in
  // single-player instead of the party dedicated server.
  freeciv: ["--autoconnect", "--server", "{host}", "--port", "{port}"],
  bzflag: ["{host}:{port}"],
  // Quake-lineage engines all inherit the same console command.
  "red-eclipse": ["redeclipse://{host}:{port}"],
  xonotic: ["+connect", "{host}:{port}"],
  "star-wars-jedi-knight-ii": ["+connect", "{host}:{port}"],
  openarena: ["+connect", "{host}:{port}"],
  unvanquished: ["+connect", "{host}:{port}"],

  // RTS / Turn-based & Classic Engines
  // Wesnoth stops with "unrecognised option" on --host.
  "battle-for-wesnoth": ["--server", "{host}:{port}"],
  "0-ad": ["-autostart-client={host}", "-autostart-port={port}"],
  "0ad": ["-autostart-client={host}", "-autostart-port={port}"],
  keeperfx: ["-connect", "{host}:{port}"],
  "marathon": ["-connect", "{host}:{port}"],
  "marathon-2": null,
  "marathon-infinity": ["-connect", "{host}:{port}"],
  "aleph-one": ["-connect", "{host}:{port}"],
  alephone: ["-connect", "{host}:{port}"],
  freedoom: ["-iwad", "{iwad}", "+connect", "{host}:{port}", "+colorset", "{colorset}"],
  zandronum: ["-iwad", "{iwad}", "+connect", "{host}:{port}", "+colorset", "{colorset}"],
  triplea: ["-Dserver.address={host}", "-Dserver.port={port}"],
  "space-station-14": ["--connect-address", "ss14://{host}:{port}"],
  veloren: ["--connect", "{host}:{port}"],
  "wolfenstein-enemy-territory": ["+connect", "{host}:{port}"],
  /*
   * ECWolf joins with `--join <host>` and hosts with `--host <nodes>` — see
   * ARBITER_LAUNCH_ARGS. The port is omitted deliberately: both sides default
   * to 5029, and --join takes host[:port] only when it differs.
   */
  wolfenstein: ["--join", "{host}"],
  "beyond-all-reason": null,
  /*
   * Zero-K joins from its own lobby, not from a flag.
   *
   * This carried `--connect={host}:{port}`, which was never exercised: the
   * only thing that would have supplied a host was a PlayBound-provisioned
   * room, and those never started — spring-dedicated does not take the flags
   * that recipe passed. The game's actual path is Multiplayer → Custom
   * Battles over the party's overlay, so null is the honest answer and the
   * player is shown the address instead of being launched with a flag nobody
   * has confirmed the client reads.
   */
  "zero-k": null,
  flightgear: ["--multiplay=out,10,{host},{port}"],
  // OpenTS joins via in-game Network over Virtual LAN / UDP broadcast.
  opents: null,
  mrboom: ["-C", "{host}"],
  /*
   * RetroArch netplay ROM games — same -C join mechanism as Mr. Boom.
   * See docs/retroarch-netplay-games.md for adding more.
   */
  "baseball-stars": ["-C", "{host}"],
  "baseball-stars-2": ["-C", "{host}"],
  "super-sidekicks": ["-C", "{host}"],
  "soccer-brawl": ["-C", "{host}"],
  /*
   * Host only, deliberately — there is no {port} to give it.
   *
   * --connect takes a bare host and the client then scans it for the server:
   * cdogs.c hands connectAddr.host to NetClientTryScanAndConnect, which calls
   * TryScanHost, and the port never leaves the client's own ListenPort config
   * (default 34219). Templating {host}:{port} here would pass a string ENet
   * cannot resolve and every join would fail.
   *
   * The game's own --help calls this Experimental. It is wired anyway because
   * a working co-op run is worth having, but that is why the adapter carries
   * no verified self-host flag.
   */
  "c-dogs-sdl": ["--connect={host}"],
  
  // Third-party engines / Source Ports
  "the-ur-quan-masters": null,
  uqm: null,
  daggersfall: null,
  morrowind: ["--connect={host}:{port}"],
  tes3mp: ["--connect={host}:{port}"],

  // Source / Valve Engines
  "team-fortress-2": ["+connect", "{host}:{port}"],
  "goldeneye-source": ["+connect", "{host}:{port}"],
  // https://docs.smartlydressedgames.com/en/latest/about/launch-options.html
  unturned: ["+connect", "{host}:{port}"],
  "renegade-x": ["{host}:{port}"],
  "fistful-of-frags": ["+connect", "{host}:{port}"],
  "no-more-room-in-hell": ["+connect", "{host}:{port}"],
  "counter-strike-2": ["+connect", "{host}:{port}"],
  "counter-strike-source": ["+connect", "{host}:{port}"],
  // These dedicated clients join from their own multiplayer/address menus.
  // Explicit null makes Join Game surface and copy the party server address.
  "battlefield-1943": null,
  terraria: null,
  "core-keeper": null,
  factorio: ["--mp-connect","{host}:{port}"],
  necesse: null,
  barotrauma: null,
  "dota-2": ["+connect", "{host}:{port}"],
  "alien-swarm": ["+connect", "{host}:{port}"],
  "alien-swarm-reactive-drop": ["+connect", "{host}:{port}"],

  // Mindustry takes `ip:port` as argv (same as the catalog recipe). Without
  // this, playGame's client-connect override launched the vanilla client.
  mindustry: ["{host}:{port}"],
  ysoccer: ["--connect={host}", "--tcp-port={port}", "--udp-port={port}"],
  "re-volt-rvgl": ["-lobby", "{host}:{port}"],
  revolt: ["-lobby", "{host}:{port}"],
  rvgl: ["-lobby", "{host}:{port}"],
  /*
   * OpenTyrian 2000 is symmetric peer-to-peer, not host/joiner: per the
   * engine's own --help, both players run `--net=HOST[:PORT]` pointed at each
   * other, at the same time, and take seats 1 and 2 via --net-player-number.
   * There is no server to connect to, so the seat cannot be hardcoded to 2 —
   * that had both sides claiming player 2. See SYMMETRIC_PEER_GAMES.
   */
  "opentyrian-2000": [
    "--net={host}:{port}",
    "--net-player-number={playerNumber}",
    "--net-player-name={name}",
  ],
  opentyrian: [
    "--net={host}:{port}",
    "--net-player-number={playerNumber}",
    "--net-player-name={name}",
  ],
  srb2: ["+connect", "{host}:{port}"],
  srb2kart: ["+connect", "{host}:{port}"],
  jfsw: ["-net", "{host}:{port}"],
  // Dune Legacy only accepts the server address from its Internet Game menu.
  "dune-legacy": null,
  // OpenMOHAA inherits the id Tech console-style direct connect command.
  openmohaa: ["+connect", "{host}:{port}"],

  /*
   * Hedgewars joins by URL, not by flag.
   *
   * There is no --connect: the shipped 1.0.0 frontend's entire long-option
   * list is --nick/--port/--fullscreen/… and nothing to name a server, so the
   * `["--connect", "{host}:{port}"]` the catalog recipe carried could never
   * have worked. What it does support is a positional hwplay:// URL —
   * "hwplay://<HOST>[:<PORT>]", per the project's HWPlaySchemeSyntax page —
   * which is exactly how its own web server list links work. Port is optional
   * and defaults to 46631, the same port the adapter already hosts on.
   *
   * This was previously null, meaning "paste the address in-game", which
   * worked but made joining a party manual for no reason.
   */
  hedgewars: ["hwplay://{host}:{port}"],
  supertuxkart: ["--connect-now={host}:{port}"],

  // In-game Room Code / Lobby Joins / Direct Network — no CLI join; show host:port to paste.
  holocure: null,
  "dungeon-keeper-gold": null,
  starcraft: null,
  "deus-ex-goty-edition": null, // HX joins a dedicated server through Net Game → IP Address.
  openlara: null,
  "flatout-2": null,
  hindstrike: null,
  "hindstrike-homebrew-retroarch": null,
};

/**
 * What the player *hosting* a peer game launches with.
 *
 * Most games in this file have a server on one side and a client on the other,
 * so one connect template covers everybody: the joiner gets flags, the host
 * gets none because a separate dedicated process is doing the listening.
 *
 * A few games have no such process. ECWolf's multiplayer is peer lock-step
 * with an arbiter node, and the arbiter is somebody's ordinary game started
 * with `--host <number of nodes>` — per the project's multiplayer guide,
 * "ecwolf --host 2" against "ecwolf --join 192.168.0.100". Without this the
 * leader launched with no network flags at all, nothing was ever listening,
 * and every member's --join dialled a machine that was playing single-player.
 *
 * `{nodes}` is how many players the arbiter waits for, which is the size of
 * the party.
 */
const ARBITER_LAUNCH_ARGS = {
  wolfenstein: ["--host", "{nodes}"],
};

/**
 * The host's argv for a peer game, or null when hosting needs no flags.
 */
function arbiterLaunchArgs(slug) {
  const key = String(slug || "");
  return ARBITER_LAUNCH_ARGS[key] || null;
}

/** Whether this game's host launches differently from its joiners. */
function hasArbiterLaunch(slug) {
  return Boolean(arbiterLaunchArgs(slug));
}

const DEFAULT_GAME_PORTS = {
  "arma-cold-war-assault-remastered": 1985,
  "f-e-a-r-platinum": 27888,
  "star-wars-dark-forces-remaster": 33101,
  // RetroArch FBNeo netplay hosts on TCP 55435. The party's self-host probe
  // must see this listener before guests try to join over NetBird.
  "baseball-stars": 55435,
  "baseball-stars-2": 55435,
  "super-sidekicks": 55435,
  "soccer-brawl": 55435,
  /* ECWolf's own default; --join takes host[:port] and omits it when default. */
  wolfenstein: 5029,
  "star-wars-jedi-knight-ii": 28070,
  openarena: 27960,
  "wolfenstein-enemy-territory": 27960,
  flightgear: 5000,
  factorio: 34197,
  "battlefield-1943": 18300,
  terraria: 7777,
  ysoccer: 24500,
  "battle-for-wesnoth": 15000,
  "red-eclipse": 28801,
  xonotic: 26000,
  freeciv: 5556,
  srb2: 5029,
  srb2kart: 5029,
  jfsw: 1997,
  "opentyrian-2000": 1333,
  opentyrian: 1333,
  openttd: 3979,
  openra: 1234,
  openhv: 1255,
  hypersomnia: 8412,
  openrct2: 11753,
  "tf2-classified": 27015,
  ddnet: 8303,
  teeworlds: 8303,
  "sonic-robo-blast-2-kart": 5029,
  bombsquad: 43210,
  assaultcube: 28763,
  "medal-of-honor-allied-assault": 12203,
  luanti: 30000,
  mindustry: 6567,
  // Hedgewars' own default when an hwplay:// URL omits the port.
  hedgewars: 46631,
  /*
   * Hurry Curry's server is a WebSocket listener on 27032 (protocol.md
   * "Ports"); 8888 was never a port the game uses.
   */
  "hurry-curry": 27032,
  zandronum: 10666,
  freedoom: 10666,
  veloren: 14004,
  unvanquished: 27960,
  bzflag: 5154,
  keeperfx: 5555,
  triplea: 3303,
  "0ad": 20595,
  "0-ad": 20595,
  "dune-legacy": 28747,
  openmohaa: 12203,
  "alien-swarm": 27015,
  "alien-swarm-reactive-drop": 27015,
  supertuxkart: 2759,
  /* RVGL lobby; mirrors adapters.ts selfHost.port. */
  "re-volt-rvgl": 2310,
  revolt: 2310,
  rvgl: 2310,
  "re-volt": 2310,
};

/**
 * Transport the host listens on, for party self-host readiness.
 *
 * UDP (and ENet) sockets never accept a TCP probe, so the launcher must mark
 * self-host ready after launch rather than waiting for probeLocalServer.
 * Default "tcp" keeps the existing probe path for games we have not listed.
 */
const DEFAULT_GAME_PROTOCOLS = {
  "arma-cold-war-assault-remastered": "udp",
  "f-e-a-r-platinum": "udp",
  "re-volt-rvgl": "udp",
  revolt: "udp",
  rvgl: "udp",
  "re-volt": "udp",
  /* STK uses ENet; TCP connect to 2759 never succeeds. */
  supertuxkart: "udp",
  bombsquad: "udp",
  "star-wars-jedi-knight-ii": "udp",
  openarena: "udp",
  luanti: "udp",
  flightgear: "udp",
  factorio: "udp",
  "battlefield-1943": "udp",
  "red-eclipse": "udp",
  xonotic: "udp",
  "wolfenstein-enemy-territory": "udp",
  hypersomnia: "udp",
  ddnet: "udp",
  "tf2-classified": "udp",
  "alien-swarm-reactive-drop": "udp",
  openrct2: "tcp",
  teeworlds: "udp",
  assaultcube: "udp",
};

function defaultGamePort(slug) {
  return DEFAULT_GAME_PORTS[String(slug || "").toLowerCase()] || 0;
}

/** "tcp" | "udp" | "both" — drives self-host auto-ready vs TCP probe. */
function defaultGameProtocol(slug) {
  return DEFAULT_GAME_PROTOCOLS[String(slug || "").toLowerCase()] || "tcp";
}

/** Templates for a slug, or null when the client cannot join from the CLI. */
function clientConnectArgs(slug, editionSlug) {
  if (slug === "quake-ii-enhanced" && editionSlug === "original") return ["+connect", "{host}:{port}"];
  if (slug === "rimworld" && editionSlug === "rimworld-together") return null;
  if (slug === "rollercoaster-tycoon" && editionSlug === "openrct2") return CLIENT_CONNECT_ARGS.openrct2;
  if (slug === "teeworlds" && editionSlug === "ddnet") return CLIENT_CONNECT_ARGS.ddnet;
  if (slug === "team-fortress-2" && editionSlug === "tf2-classified") return CLIENT_CONNECT_ARGS["tf2-classified"];
  // The Remaster itself is single-player and does not know these flags.
  if (slug === "star-wars-dark-forces-remaster" && editionSlug !== "co-op-edition") return undefined;
  const key = String(slug || "");
  if (!Object.prototype.hasOwnProperty.call(CLIENT_CONNECT_ARGS, key)) return undefined;
  return CLIENT_CONNECT_ARGS[key];
}

/**
 * Games where both players connect to each other, rather than one hosting.
 *
 * The party model assumes a host: the leader launches plainly and everyone
 * else is handed its address. These games have no server — each side passes
 * the *other* side's address and a distinct seat number, simultaneously. Left
 * on the default path the leader launched with no network flags at all, so
 * the joiner dialled a peer that was never listening and both sat in
 * single-player.
 *
 * Membership means two things to the launch path: the leader also needs a
 * peer address, and the seat number comes from who is leader rather than
 * being fixed.
 */
const SYMMETRIC_PEER_GAMES = new Set(["opentyrian-2000", "opentyrian"]);

/** True when both sides dial each other instead of one hosting. */
function isSymmetricPeerGame(slug) {
  return SYMMETRIC_PEER_GAMES.has(String(slug || ""));
}

/** True when this slug's connect syntax is owned here rather than by the catalog. */
function hasClientConnectArgs(slug, editionSlug) {
  // An explicit null means this edition joins from its own menu.
  return clientConnectArgs(slug, editionSlug) !== undefined;
}

/** True when we know the client offers no command-line join. */
function joinsFromInGameMenu(slug, editionSlug) {
  return clientConnectArgs(slug, editionSlug) === null;
}

function freedoomIwadName(editionSlug) {
  const ed = String(editionSlug || "").toLowerCase();
  if (ed.includes("phase-1") || ed.includes("phase1") || ed === "1") return "freedoom1.wad";
  if (ed.includes("freedm") || ed.includes("dm")) return "freedm.wad";
  return "freedoom2.wad";
}

/**
 * Doom/GZDoom player colorset (0–7). Distinct seats in a party map to distinct
 * palettes; otherwise hash the display name so two friends don't both spawn green.
 */
function doomColorset(join) {
  const seat = Number(join?.playerNumber);
  if (Number.isFinite(seat) && seat >= 1) return Math.floor(seat - 1) % 8;
  const name = String(join?.name || "").trim();
  if (!name) return 0;
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h % 8;
}

/**
 * At most 24 printable ASCII characters, for clients that refuse any other name.
 * The fallback is numbered because those servers also refuse two equal names.
 */
function shortPlayerName(name) {
  const clean = String(name || "").replace(/[^\x20-\x7e]/g, "").trim().slice(0, 24).trim();
  return clean || `Player ${1000 + Math.floor(Math.random() * 9000)}`;
}

function applyConnectTemplates(templates, join, editionSlug) {
  const mod = join?.mod || openRaModName(editionSlug || join?.edition);
  const iwad = freedoomIwadName(editionSlug || join?.edition);
  const colorset = String(doomColorset(join));
  return templates.map((template) =>
    String(template)
      .replaceAll("{host}", join?.host || "")
      .replaceAll("{port}", String(join?.port || ""))
      .replaceAll("{name}", join?.name || "")
      .replaceAll("{shortName}", () => shortPlayerName(join?.name))
      // OpenRA needs the mod named or it joins with whatever it last had open.
      .replaceAll("{mod}", mod || "ra")
      .replaceAll("{iwad}", iwad)
      .replaceAll("{colorset}", colorset)
      // Public Hurry Curry servers sit behind TLS on 443. Our own rooms don't.
      .replaceAll("{ws}", Number(join?.port) === 443 ? "wss" : "ws")
      /*
       * Which seat this player takes in a two-player peer game. Both sides run
       * the same command line except for this, and if they agree on it they
       * both pilot the same ship and neither sees the other. Defaults to 2,
       * the joining side, because that is the only case that existed before
       * peer games could be hosted from inside a party.
       */
      .replaceAll("{playerNumber}", String(join?.playerNumber || 2))
      /*
       * How many players the arbiter waits for. Two is the floor because a
       * one-node "multiplayer" game is a single-player game that never starts.
       */
      .replaceAll("{nodes}", String(Math.max(2, Number(join?.nodes) || 2)))
  );
}

const TEMPLATE_TOKEN = /\{(host|port|name|shortName|mod|playerNumber|iwad|nodes|colorset|ws)\}/;

/**
 * Args to pass on a plain launch — one with no server to join.
 *
 * A connect list is a command line, not a bag of independent flags. Filtering
 * out only the elements containing a placeholder splits pairs: Unvanquished's
 * `["+connect", "{host}:{port}"]` became a bare `+connect`, and the engine
 * rejected it with `URL "+connect" contains forbidden character '+'`. Twelve
 * hosted games had the same shape — `-n`, `--host`, `-connect`, `--address`
 * — and only survived because their engines happen to ignore a dangling flag.
 *
 * So a list is all-or-nothing: if any element is templated the whole thing
 * belongs to joining and is dropped. Genuinely static args, like P99's
 * `patchme`, carry no placeholder and still apply.
 */
function staticLaunchArgs(connectArgs) {
  if (!Array.isArray(connectArgs) || connectArgs.length === 0) return [];
  if (connectArgs.some((t) => TEMPLATE_TOKEN.test(String(t)))) return [];
  return connectArgs.map(String);
}

module.exports = {
  ARBITER_LAUNCH_ARGS,
  arbiterLaunchArgs,
  hasArbiterLaunch,
  CLIENT_CONNECT_ARGS,
  SYMMETRIC_PEER_GAMES,
  clientConnectArgs,
  hasClientConnectArgs,
  isSymmetricPeerGame,
  joinsFromInGameMenu,
  applyConnectTemplates,
  staticLaunchArgs,
  defaultGamePort,
  defaultGameProtocol,
  openRaModName,
  doomColorset,
};
