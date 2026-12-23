import type { GuideClip } from "../trailers";
import { TRAILERS } from "../trailers";

/** What each game does on one screen. Prices come from the catalog when the page renders. */
export type CouchGame = {
  title: string;
  slug: string;
  /** Most people on one screen working together, and against each other. */
  together?: number;
  against?: number;
  /** Usual US price in cents, used only if the catalog has no price. */
  usual: number;
  download: string;
  runsOn: string;
  style: string;
  images: string[];
  pixelated?: boolean;
  video?: GuideClip;
  youtube?: string;
};

export const COUCH_GAMES = {
  tmnt: { title: "TMNT: Rescue-Palooza!", slug: "tmnt-rescue-palooza", together: 4, usual: 0, download: "200 MB", runsOn: "Windows", style: "Brawler", images: ["tmnt-1", "tmnt-3", "tmnt-2", "tmnt-0"], pixelated: true, youtube: "Kry2MzxPeTo" },
  streets: { title: "Streets of Rage Remake", slug: "streets-of-rage-remake", together: 2, against: 2, usual: 0, download: "219 MB", runsOn: "Windows", style: "Brawler", images: ["sorr-1", "sorr-2", "sorr-0"], pixelated: true, youtube: "NFaN7Zlgas8" },
  bombsquad: { title: "BombSquad", slug: "bombsquad", together: 8, against: 8, usual: 0, download: "300 MB", runsOn: "Windows, Mac, Linux", style: "Party chaos", images: ["bomb-3", "bomb-2", "bomb-5"], youtube: "OcaqVrCwIOs" },
  quake: { title: "Quake II Enhanced", slug: "quake-ii-enhanced", together: 4, against: 8, usual: 999, download: "4.3 GB", runsOn: "Windows", style: "Shooter", images: ["q2-1", "q2-2", "q2-5", "q2-7"], youtube: "B9CE8iF5pxc" },
  stardew: { title: "Stardew Valley", slug: "stardew-valley", together: 4, usual: 1499, download: "660 MB", runsOn: "Windows, Mac, Linux", style: "Farm life", images: ["star-0", "star-2", "star-1", "star-6"], video: TRAILERS.stardew },
  xmen: { title: "X-Men Arcade Remake", slug: "x-men-arcade-remake", together: 4, usual: 0, download: "150 MB", runsOn: "Windows", style: "Brawler", images: ["xmen-0", "xmen-2", "xmen-1"], pixelated: true },
  cdogs: { title: "C-Dogs SDL", slug: "c-dogs-sdl", together: 4, against: 4, usual: 0, download: "100 MB", runsOn: "Windows, Mac, Linux", style: "Top-down shooter", images: ["cdogs-0", "cdogs-2"], pixelated: true, video: TRAILERS.cdogs },
  relic: { title: "Relic Hunters Zero: Remix", slug: "relic-hunters-zero-remix", together: 2, usual: 0, download: "75 MB", runsOn: "Windows, Mac", style: "Twin-stick shooter", images: ["relic-0", "relic-7", "relic-4", "relic-2"], youtube: "5oPnywh2xGI" },
  tyrian: { title: "OpenTyrian 2000", slug: "opentyrian-2000", together: 2, usual: 0, download: "25 MB", runsOn: "Windows, Mac, Linux", style: "Space shooter", images: ["tyr-0", "tyr-1", "tyr-2"], pixelated: true, youtube: "KJAdPHEh35E" },
  supertuxkart: { title: "SuperTuxKart", slug: "supertuxkart", against: 4, usual: 0, download: "900 MB", runsOn: "Windows, Mac, Linux", style: "Kart racing", images: ["stk-0", "stk-1", "stk-3"], youtube: "H1Lo7PlTGBk" },
  basketball: { title: "Regular Human Basketball", slug: "regular-human-basketball", against: 4, usual: 499, download: "2 GB", runsOn: "Windows, Mac, Linux", style: "Robots, somehow", images: ["rhb-0", "rhb-1", "rhb-5", "rhb-2"], video: TRAILERS.basketball },
  hurrican: { title: "Hurrican", slug: "hurrican", together: 2, usual: 0, download: "39 MB", runsOn: "Windows, Linux", style: "Run and gun", images: ["hur-cover"] },
  openseek: { title: "openSEEK", slug: "openseek", together: 2, usual: 0, download: "35 MB", runsOn: "Windows, Mac, Linux", style: "Tanks and helicopters", images: ["seek-cover"] },
  metalSlug: { title: "Metal Slug", slug: "metal-slug", together: 2, usual: 799, download: "57 MB", runsOn: "Windows", style: "Run and gun", images: ["slug-0", "slug-2", "slug-6"], pixelated: true },
  doubleDragon: { title: "Double Dragon Trilogy", slug: "double-dragon-trilogy", together: 2, usual: 599, download: "130 MB", runsOn: "Windows", style: "Brawler", images: ["dd-0", "dd-2", "dd-4"], pixelated: true },
  brawlhalla: { title: "Brawlhalla", slug: "brawlhalla", against: 8, usual: 0, download: "800 MB", runsOn: "Windows, Mac", style: "Platform fighter", images: ["brawl-3", "brawl-1", "brawl-4"] },
  revolt: { title: "Re-Volt (RVGL)", slug: "re-volt-rvgl", against: 4, usual: 0, download: "5 GB", runsOn: "Windows, Mac, Linux", style: "Toy car racing", images: ["rvgl-cover"] },
  mrboom: { title: "Mr. Boom", slug: "mrboom", against: 8, usual: 0, download: "50 MB", runsOn: "Windows, Mac, Linux", style: "Bomb mazes", images: ["mrb-cover"] },
} satisfies Record<string, CouchGame>;

export type CouchKey = keyof typeof COUCH_GAMES;

export type CouchPick = {
  game: CouchKey;
  about: string;
  players: string;
  controllers: string;
  adds: string;
  tip?: string;
  /** From our own review of the game, with the date it was last checked. */
  verdict?: [quote: string, reviewed: string];
};

export const FOR_TWO: CouchPick[] = [
  {
    game: "streets",
    about: "Eight years of fan work, one enormous brawl. The route branches, so your second run isn’t your first, and Blaze’s shop sells rule-breaking cheats with money you earned by punching.",
    players: "2 on one screen",
    controllers: "A pad each, or one on keyboard",
    adds: "Our launch fix, so it starts instead of showing a blank window, plus save backups on Windows, Mac and Linux",
    tip: "Check the friendly-damage option before you start. Then blame it.",
    verdict: ["An arcade trilogy treated like a box of action figures.", "August 30, 2026"],
  },
  {
    game: "tyrian",
    about: "Co-op with an actual idea in it. Your two ships can lock together into the Steel Dragon: one of you flies, the other aims the turret. Nobody will agree on who’s better at which.",
    players: "2 on one screen",
    controllers: "A pad each, or one on keyboard",
    adds: "Your controller’s buttons written into the game on first launch, save backups, and a one-click Mac version",
    tip: "Fly into each other to combine.",
    verdict: ["Twenty minutes in you are not playing a shmup so much as running a build.", "August 24, 2026"],
  },
  {
    game: "relic",
    about: "Space ducks with guns. Seven hunters, a dozen levels and never quite enough ammunition, which turns “after you” into a negotiation. The best 75 MB on this page.",
    players: "2 on one screen",
    controllers: "Two pads, or a pad and the keyboard",
    adds: "Save backups on Windows, and a party with voice when you can’t be in the same room",
    tip: "Endless mode is for once you trust each other.",
  },
];

export const FOR_FOUR: CouchPick[] = [
  {
    game: "tmnt",
    about: "Pick a stage from the city map, rescue whoever Shredder kidnapped, and they join your character list. It starts with four turtles and ends with sixty fighters.",
    players: "4 on one screen",
    controllers: "Four pads, or phones to fill the gaps",
    adds: "Controller buttons set up on first launch, our launch fix, save backups, and a seat for a friend online",
    verdict: ["Sixty characters and four pads on one couch still feels like the NES TMNT cabinet.", "September 11, 2026"],
  },
  {
    game: "quake",
    about: "A whole shooter campaign in split-screen, and then four more campaigns. The rare couch game that still has something left in week three. Big TV strongly advised.",
    players: "4 in co-op, up to 8 fighting each other",
    controllers: "A pad each",
    adds: "A free server from your party for the original edition, and campaign save backups on Windows",
    verdict: ["Ten dollars buys you five campaigns.", "September 22, 2026"],
  },
  {
    game: "stardew",
    about: "One farm, four opinions about it. Somebody waters, somebody fishes, somebody is “just checking the mines”. The slowest game here and the one you’ll still be playing in March.",
    players: "4 in split-screen",
    controllers: "Keyboard for player one, a pad for everyone else",
    adds: "The farm backed up after each session on Windows, Mac and Linux. Start on the couch, keep it for years",
    tip: "Build a cabin for each extra farmer first. That’s their way in.",
  },
];

export const RIVALS: CouchPick[] = [
  {
    game: "bombsquad",
    about: "Floppy little fighters, short fuses, long drops. Play hockey with explosives, or team up against waves of enemies when the grudges get out of hand.",
    players: "8 on one screen",
    controllers: "Pads, keyboard or phones",
    adds: "A free server for up to 8 when someone can’t make it, and a one-click Mac version",
    tip: "Start with Bomber Hockey. Rules are optional.",
  },
  {
    game: "supertuxkart",
    about: "The free kart racer you hoped existed. Four-way split-screen, daft items and tracks good enough to argue about. A penguin will hit you with a cake.",
    players: "4 in split-screen",
    controllers: "A pad each, or one on keyboard",
    adds: "A live list of public servers for after everyone goes home, and story progress backups",
    tip: "Set the difficulty for your slowest driver.",
    verdict: ["The kind of free game that’s impossible not to recommend.", "July 29, 2026"],
  },
  {
    game: "basketball",
    about: "Two giant robot basketball players, each driven from the inside by people who won’t listen. You can also board the other team’s robot and switch off its thrusters.",
    players: "2 against 2 is the sweet spot",
    controllers: "Pads, with room for plenty",
    adds: "A remote seat. A friend sees your screen and takes a controller from their own PC",
    tip: "Agree who steers and who runs the magnet arm. Ignore that agreement.",
    verdict: ["A shouting game. Someone drives the legs, someone flings the arm, the ball does something nobody planned.", "October 17, 2026"],
  },
];

export const EVENINGS: { title: string; images: string[]; plan: [when: string, what: string][] }[] = [
  {
    title: "Four friends, no money",
    images: ["tmnt-1", "cdogs-2", "bomb-3"],
    plan: [
      ["7:30", "TMNT: Rescue-Palooza! while the pizza is on its way"],
      ["8:30", "C-Dogs SDL, with friendly fire off"],
      ["9:15", "C-Dogs SDL, with friendly fire on"],
      ["10:00", "BombSquad hockey, to settle it"],
    ],
  },
  {
    title: "Two people, one long night",
    images: ["tyr-0", "relic-0", "sorr-1"],
    plan: [
      ["8:00", "OpenTyrian 2000. Take turns on the turret"],
      ["9:00", "Relic Hunters Zero: Remix"],
      ["10:00", "Streets of Rage Remake. A run takes about 90 minutes"],
    ],
  },
  {
    title: "Eight people who barely know each other",
    images: ["bomb-2", "brawl-3", "rhb-1"],
    plan: [
      ["8:00", "BombSquad, all eight, no rules explained"],
      ["8:45", "Brawlhalla free-for-all"],
      ["9:30", "Regular Human Basketball, winner stays on"],
      ["Late", "BombSquad again. It’s always BombSquad again"],
    ],
  },
];
