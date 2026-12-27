import type { Comparison } from "@/lib/data/comparisons";

// The first decision is about the feel of the game. The next two come from
// that matchup's editorial table, so the quiz and the article stay in sync.
export const openingChoices: Record<string, [string, string]> = {
  "beyond-all-reason-vs-zero-k": [
    "Run a war economy right on the edge",
    "Draw a front line and let smart units handle the details",
  ],
  "0ad-vs-openra": ["Grow a village into an ancient city", "Sneak a tank column past the radar"],
  "luanti-vs-minecraft": ["Build my own sandbox from mods", "Punch a tree and survive the first night"],
  "endless-sky-vs-naev": ["Plot a trade route and build a fleet", "Throw my ship into a dogfight"],
  "xonotic-vs-unvanquished": ["Chain jumps through an arena", "Defend the last human spawn against aliens"],
  "dune-legacy-vs-openra": [
    "Keep the harvesters away from sandworms",
    "Play a modern take on classic RTS battles",
  ],
  "daggerfall-vs-morrowind": ["Get lost in an enormous dungeon", "Follow directions to a mushroom tower"],
  "daggerfall-vs-tes-arena": ["Rise through a guild and buy a house", "See where The Elder Scrolls began"],
  "asherons-call-vs-everquest": ["Build a character skill by skill", "Find a group that needs my class"],
  "final-fantasy-xi-vs-everquest": ["Change jobs on one character", "Make a name for myself in one class"],
  "marathon-vs-marathon-2": ["Unravel a mystery aboard a colony ship", "Take the fight to an alien planet"],
  "openarena-vs-xonotic": ["Relive a Quake III deathmatch", "Learn to fly across a map with a blaster"],
  "quake-champions-vs-openarena": [
    "Pick a champion for a special ability",
    "Give everyone the same starting tools",
  ],
  "wolfenstein-enemy-territory-vs-team-fortress-2": [
    "Blow a bridge behind enemy lines",
    "Push a cartoon bomb past a sentry nest",
  ],
  "old-school-runescape-vs-albion-online": [
    "Work on skills between quests",
    "Risk my gear to bring home a fortune",
  ],
  "star-wars-the-old-republic-vs-star-wars-knights-of-the-old-republic": [
    "Join a guild in a living galaxy",
    "Take a crew through one complete story",
  ],
  "pokemon-blaze-online-vs-pokemmo": [
    "Discover a fan-made region",
    "Return to the familiar routes with other trainers",
  ],
  "relic-hunters-zero-remix-vs-holocure": ["Dodge bullets with a friend", "Build a screen-clearing solo loadout"],
  "openciv3-vs-freeciv": ["Return to the Civilization III rules", "Tune the rules for a multiplayer empire"],
  "endless-sky-vs-freelancer": ["Watch my trade fleet grow from above", "Fly a fighter through a 3D trade lane"],
  "the-ur-quan-masters-vs-freelancer": ["Talk my way into an alien alliance", "Take contracts and fly in 3D"],
  "privateer-gemini-gold-vs-freelancer": [
    "Work the Gemini sector from a cockpit",
    "Steer through a firefight with the mouse",
  ],
  "stalker-shadow-of-chernobyl-vs-clear-sky": [
    "Piece together the mystery of the Zone",
    "Fight for territory in the faction war",
  ],
  "dota-2-vs-league-of-legends": ["Deny creeps and master the courier", "Win lane with a string of skill shots"],
  "valorant-vs-counter-strike-2": ["Set up a teammate with agent powers", "Master a smoke throw anyone can learn"],
  "war-thunder-vs-world-of-tanks": ["Bring a plane into a ground battle", "Focus the whole battle on tanks"],
  "srb2kart-vs-supertuxkart": [
    "Master a tight drift at Sonic speed",
    "Race the open-source mascots around a farm",
  ],
  "privateer-gemini-gold-vs-naev": [
    "Fly a 3D cockpit in Wing Commander space",
    "Watch the whole dogfight from above",
  ],
  "privateer-gemini-gold-vs-endless-sky": ["Fly every run from the cockpit", "Trade up from one ship to a fleet"],
  "openarena-vs-unvanquished": [
    "Control the weapons and armor pickups",
    "Build a base and evolve into a larger alien",
  ],
  "star-wars-galaxies-vs-star-wars-the-old-republic": [
    "Open a shop in a player city",
    "Follow a voiced class story",
  ],
  "stalker-call-of-pripyat-vs-clear-sky": [
    "Explore the aftermath of a helicopter crash",
    "Take sides in a faction war",
  ],
  "stalker-anomaly-vs-call-of-pripyat": ["Write my own survival story", "Follow a focused investigation"],
  "valorant-vs-apex-legends": ["Hold a tight angle on the bomb site", "Slide down a hill to rescue my squad"],
  "quake-champions-vs-team-fortress-2": ["Time the next armor pickup", "Keep the team alive as a Medic"],
  "ur-quan-masters-vs-endless-sky": [
    "Save Earth through unlikely alliances",
    "Build a shipping business at my own pace",
  ],
  "bzflag-vs-xonotic": ["Steal a flag in a jumping tank", "Rocket jump into a duel"],
  "star-wars-the-old-republic-vs-guild-wars-2": [
    "Choose a side in a Star Wars story",
    "Join a world event with passing strangers",
  ],
  "dune-legacy-vs-starcraft": ["Protect spice harvesters on Arrakis", "Learn three radically different armies"],
  "re-volt-rvgl-vs-trackmania": ["Race toy cars down supermarket aisles", "Shave a hundredth off a perfect lap"],
  "openhv-vs-openra": ["Protect a mining pod on an alien world", "Revisit the battlefields of Red Alert"],
  "openhv-vs-starcraft": ["Learn a compact pixel-art RTS", "Master the differences between three species"],
  "triplea-vs-freeciv": ["Plan the next front in a world war", "Build a civilization from its first settler"],
  "triplea-vs-battle-for-wesnoth": [
    "Move armies across a global map",
    "Keep a veteran alive through the campaign",
  ],
  "rollercoaster-tycoon-vs-openttd": [
    "Design a coaster that keeps guests queuing",
    "Untangle the junction outside a busy station",
  ],
  "stunt-rally-vs-trackmania": [
    "Wrestle a car through a gravel turn",
    "Repeat a stunt until the landing is perfect",
  ],
  "super-sidekicks-vs-soccer-brawl": [
    "Win a classic arcade soccer tournament",
    "Fire a charged shot with a cyborg",
  ],
  "super-sidekicks-vs-ysoccer": ["Line up an arcade close-up shot", "Bend a pass from a top-down view"],
  "baseball-stars-2-vs-super-sidekicks": ["Swing for the fences", "Volley one into the top corner"],
  "soccer-brawl-vs-ysoccer": ["Blast the defense with power shots", "Build a goal with quick passes"],
  "x-men-arcade-remake-vs-metal-slug-remake": [
    "Clear a street with mutant powers",
    "Run and gun through a hail of bullets",
  ],
  "tmnt-rescue-palooza-vs-x-men-arcade-remake": [
    "Rescue and unlock a huge cast of characters",
    "Relive an X-Men arcade run",
  ],
  "srb2kart-vs-srb2": ["Drift around a rival in a kart", "Find a shortcut through a 3D platforming stage"],
  "flatout-2-vs-trackmania": ["Put a rival through the fence", "Chase my best time without collisions"],
  "opents-vs-openra": ["Fight across a Tiberian Sun wasteland", "Switch between classic RTS settings"],
  "opents-vs-warzone-2100": ["Command the armies of Tiberian Sun", "Design a tank from researched parts"],
  "star-wars-galactic-battlegrounds-saga-vs-starcraft": [
    "Build an empire of walkers and Jedi",
    "Rush a base with a swarm of Zerglings",
  ],
  "hypersomnia-vs-counter-strike-2": ["Read a firefight from above", "Clear a corner in first person"],
  "hypersomnia-vs-valorant": ["Dodge bullets in a top-down arena", "Combine agent abilities in first person"],
  "final-fantasy-xi-vs-asherons-call": [
    "Experiment with jobs and subjobs",
    "Train individual skills in an open world",
  ],
};

export function questionsFor(cmp: Comparison) {
  const first = openingChoices[cmp.slug];
  const rows = cmp.rows.filter((r) => r.a.trim() !== r.b.trim());
  const editorial = rows.filter(
    (r) => !/size|released?|developer|engine|best first pick|best fit/i.test(r.aspect),
  );
  return [
    ...(first ? [{ aspect: "Which sounds more fun?", a: first[0], b: first[1] }] : []),
    ...editorial,
    ...rows.filter((r) => !editorial.includes(r)),
  ].slice(0, 3);
}

// A different way into each game, depending on what brought the reader here.
export const interests: Record<string, Record<string, string>> = {
  "command-and-conquer": {
    openra: "Red Alert skirmishes",
    "warzone-2100": "Designing my own tanks",
    "0ad": "Building a huge base",
  },
  "age-of-empires": { "0ad": "Ancient empires", openra: "Quick skirmishes", "warzone-2100": "Research trees" },
  "supreme-commander": {
    "beyond-all-reason": "Battles at scale",
    "zero-k": "Smart unit control",
    "warzone-2100": "Custom armies",
  },
  "cities-skylines": {
    openttd: "Fixing traffic",
    luanti: "Building block by block",
    mindustry: "Optimizing supply lines",
  },
  minecraft: {
    luanti: "Building and mods",
    veloren: "Exploring with friends",
    mindustry: "Redstone contraptions",
  },
  factorio: { mindustry: "Belts under pressure", openttd: "Train networks", luanti: "Building in 3D" },
  worms: { hedgewars: "Trick shots", supertuxkart: "Party chaos" },
  "mario-kart": { supertuxkart: "Racing with pickups", hedgewars: "Ruining a friend’s plan" },
  quake: { xonotic: "Speed and movement", "quake-champions": "Arena duels", unvanquished: "Team objectives" },
  "elite-dangerous": { "endless-sky": "Trading up to a fleet", naev: "Fighting for a faction" },
  "super-mario-bros": { supertux: "Classic platforming", supertuxkart: "Kart racing" },
  civilization: { freeciv: "One more turn", openciv3: "The Civ III era", "0ad": "Real-time battles" },
  "world-of-warcraft": {
    "guild-wars-2": "World events",
    "albion-online": "Guild warfare",
    "lord-of-the-rings-online": "Exploring the lore",
    everquest: "Old-school grouping",
  },
  "destiny-2": { warframe: "Loot and builds", xonotic: "Fast arena fights" },
  "transport-tycoon": { openttd: "Train timetables", mindustry: "Moving raw materials" },
  "need-for-speed": { "asphalt-legends": "Arcade stunts", supertuxkart: "Racing the family" },
  "mega-man": { "mega-man-unlimited": "Boss weapons", supertux: "Precision jumps" },
  "super-smash-bros": {
    brawlhalla: "Platform fighting",
    hedgewars: "Launching friends off cliffs",
    supertuxkart: "Local races",
  },
  "sensible-soccer": { ysoccer: "Aftertouch", "strikers-club": "Team play" },
  bomberman: { mrboom: "Bomb mazes", hedgewars: "Explosive chain reactions" },
  "axis-and-allies": { triplea: "Global strategy", "0ad": "Empire building", mindustry: "Wartime logistics" },
  "wing-commander-privateer": {
    "privateer-gemini-gold": "The original cockpit",
    "microsoft-allegiance": "Fleet battles",
    "endless-sky": "Cargo runs",
    naev: "Faction politics",
  },
  "sega-rally-colin-mcrae": { "trigger-rally": "Beating the clock", supertuxkart: "Wheel-to-wheel races" },
  "gradius-arcade-shmups": {
    hydorah: "Learning boss patterns",
    "opentyrian-2000": "Upgrading my weapons",
    "gradius-remake": "Dodging bullets",
    mindustry: "Surviving waves",
  },
  overwatch: {
    "team-fortress-2": "Class teamwork",
    "apex-legends": "Squad survival",
    "quake-champions": "Individual duels",
  },
  "diablo-iv": {
    veloren: "Exploring a shared world",
    "diablo-2": "Classic loot runs",
    "shattered-pixel-dungeon": "Risking a whole run",
  },
  "baldurs-gate-3": {
    "star-wars-knights-of-the-old-republic": "A party with secrets",
    "star-wars-knights-of-the-old-republic-ii-the-sith-lords": "Moral gray areas",
    "heroes-of-might-and-magic-3-complete": "Turn-based battles",
  },
};

/** Keep the verdict and the featured game together when a listing is retired. */
export function availableVerdict(page: import("@/lib/data/alternatives").AlternativePage, slugs: Set<string>) {
  if (slugs.has(page.topPick)) return page.verdict;
  return page.picks.find((pick) => slugs.has(pick.slug))?.pitch ?? page.intro;
}
