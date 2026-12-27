import { catalogIntegrations } from "@/lib/integrations/overlay";
/**
 * Games PlayBound Connect can put in a party: any adapter that is not
 * "official" (the publisher's own matchmaking). Mirrored from
 * MULTIPLAYER_ADAPTERS because that registry is ~100 KB and this is imported
 * by client components; partyAdapterSlugs.test.ts fails if the two drift.
 *
 * A game here gets the Start Party button even when its feature tags never
 * say "online" (OpenTyrian plays through the virtual LAN and was missing it).
 */
export const PARTY_ADAPTER_SLUGS: ReadonlySet<string> = new Set<string>([
  "rollercoaster-tycoon",
  "far-cry",
  "return-to-castle-wolfenstein",
  "reticulating-splines",
  "arma-cold-war-assault-remastered",
  "f-e-a-r-platinum",
  "battlefield-1942-anthology",
  "aneurism-iv",
  "star-wars-fate-of-the-galaxy",
  "stalker-anomaly",
  "stardew-valley",
  "starbound",
  "necesse",
  "dont-starve-together",
  "factorio",
  "terraria",
  "vintage-story",
  "counter-strike-source",
  "barotrauma",
  "unturned",
  "holocure",
  "sudden-strike-2-gold",
  "ysoccer",
  "openclonk",
  "assaultcube",
  "keeperfx",
  "c-dogs-sdl",
  "morrowind",
  "tes3mp",
  "warzone-2100",
  "mindustry",
  "marathon",
  "marathon-2",
  "alephone",
  "aleph-one",
  "hedgewars",
  "triplea",
  "openttd",
  "openra",
  "earth-2140-trilogy",
  "opents",
  "battle-for-wesnoth",
  "bzflag",
  "hypersomnia",
  "teeworlds",
  "openarena",
  "star-wars-jedi-knight-ii",
  "battlefield-1943",
  "red-eclipse",
  "xonotic",
  "unvanquished",
  "luanti",
  "freedoom",
  "star-wars-dark-forces-remaster",
  "freeciv",
  "supertuxkart",
  "0ad",
  "flightgear",
  "mrboom",
  "baseball-stars",
  "baseball-stars-2",
  "super-sidekicks",
  "soccer-brawl",
  "opentyrian-2000",
  "srb2",
  "jfsw",
  "yorg",
  "torcs",
  "stunt-rally",
  "starcraft",
  "deus-ex-goty-edition",
  "soldier-of-fortune-platinum-edition",
  "openciv3",
  "syndicate-wars",
  "dungeon-keeper-gold",
  "heroes-of-might-and-magic-3-complete",
  "ground-control-anthology",
  "ground-control-2-operation-exodus",
  "stronghold-crusader-hd",
  "s-t-a-l-k-e-r-shadow-of-chernobyl",
  "s-t-a-l-k-e-r-call-of-pripyat",
  "dune-legacy",
  "freelancer",
  "star-wars-galactic-battlegrounds-saga",
  "bombsquad",
  "wolfenstein",
  "space-station-14",
  "veloren",
  "medal-of-honor-allied-assault",
  "wolfenstein-enemy-territory",
  "team-fortress-2",
  "goldeneye-source",
  "alien-swarm",
  "alien-swarm-reactive-drop",
  "srb2kart",
  "flatout-2",
  "cry-of-fear",
  "counter-strike-2",
  "openhv",
  "re-volt-rvgl",
  "renegade-x",
  "exult",
  "hurry-curry",
  "sonic-robo-blast-2-kart",
  "hyperdisc-arena",
  "disciples-2-gold",
]);

/**
 * Games that go online through couch mode (the host streams the screen and friends join as
 * controllers). Mirrors couchCapableGameSlugs() in hostModes.ts, and partyAdapterSlugs.test.ts
 * fails if the two drift. These games are local co-op on paper, so their feature tags never say
 * "online"; without this list neither client offers them a Start Party button.
 */
import { LOCAL_COUCH_GAMES, ONLINE_COUCH_GAMES } from "./couchGames";
export const COUCH_PARTY_SLUGS: ReadonlySet<string> = new Set([...LOCAL_COUCH_GAMES, ...ONLINE_COUCH_GAMES]);

export const guidedPartySlugs: ReadonlySet<string> = new Set([
  // Mobile only: friends invite each other in the game.
  "call-of-duty-mobile",
  "wild-rift",
  "mechwarrior-2-mercenaries",
  "dune-2000",
  "bfme-arena",
  "offroad-recomp",
  "arcane-merchant",
  "cube-2-sauerbraten",
  "gartic-phone-the-telephone-game",
  "glest-and-glest-advanced-engine",
  "megaglest",
  "monday-night-combat",
  "no-plates",
  "parking-garage-rally-circuit",
  "top-eleven-be-a-football-manager",
  "tribes-2",
  "volleyball-legends",
  "firestorm",
  "beyond-all-reason",
  "zero-k",
  "7-days-to-die",
  "among-us",
  "ark-survival-ascended",
  "ark-survival-evolved",
  "arma-3",
  "dark-age-of-camelot",
  "dayz",
  "defilade",
  "descent",
  "diablo-hellfire",
  "drift-legends-2",
  "eden-daoc-net-fight-for-your-realm",
  "enshrouded",
  "eve-online",
  "fishing-planet",
  "fistful-of-frags",
  "goose-goose-duck",
  "grand-theft-auto-v",
  "grand-theft-auto-v-legacy",
  "hearthstone",
  "marvel-rivals",
  "mechwarrior-living-legends",
  "microsoft-allegiance",
  "minecraft",
  "monster-hunter-frontier",
  "no-more-room-in-hell",
  "omega-strikers",
  "openspades",
  "palworld",
  "pokemon-dawn-of-darkness",
  "tyr",
  "tinywind",
  "jazz-jackrabbit-2-collection",
  "poolsim",
  "populous-reincarnated",
  "project-reality-bf2",
  "project-zomboid",
  "risk-of-rain-2",
  "rust",
  "ryzom",
  "s-t-a-l-k-e-r-clear-sky",
  "satisfactory",
  "seven-kingdoms-ancient-adversaries",
  "sky-children-of-the-light",
  "sport-animals",
  "star-conflict",
  "star-trek-online",
  "star-wars-empire-at-war-gold-pack",
  "star-wars-jedi-knight-jedi-academy",
  "steel-legions",
  "supreme-commander-gold-edition",
  "sven-co-op",
  "swat-4-gold-edition",
  "the-ur-quan-masters",
  "theotown",
  "ultimate-chicken-horse",
  "umamusume-pretty-derby",
  "heavy-gear",
  "heavy-gear-ii",
  "mechwarrior-3",
  "unmech3",
  "unreal-tournament",
  "valheim",
  "villagers-and-heroes",
  "warfork",
  "warframe-mobile",
  "widelands"
]);

/**
 * Start Party eligibility, catalog first: `integrations.party.enabled` decides
 * when set; otherwise any non-official catalog adapter or couch mode counts;
 * otherwise the lists above.
 */
export function isPartyAdapterSlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  const key = slug.toLowerCase();
  const cfg = catalogIntegrations(key);
  if (cfg?.party) return cfg.party.enabled;
  if (cfg?.multiplayer && cfg.multiplayer.adapterType !== "official") return true;
  return PARTY_ADAPTER_SLUGS.has(key) || guidedPartySlugs.has(key);
}

/** Couch party eligibility, catalog first. */
export function isCouchPartySlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  const key = slug.toLowerCase();
  return Boolean(catalogIntegrations(key)?.couch) || COUCH_PARTY_SLUGS.has(key);
}
