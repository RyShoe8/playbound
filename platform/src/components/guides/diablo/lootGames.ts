import { TRAILERS, type GuideClip } from "../trailers";

/** What people miss about Diablo, in the order the globes are drawn. */
export const CRAVINGS = ["Combat", "Loot", "Friends", "Price"] as const;

export type LootGame = {
  title: string;
  /** Our catalog slug, or the Steam app id for games we don't list. */
  slug?: string;
  steam?: string;
  usual: number;
  /** 0 to 5 for combat, loot and friends, set from published features. The price rating is worked out. */
  ratings: [combat: number, loot: number, friends: number];
  /** One reason for each globe. Paid games get their price reason from the live price. */
  why: [combat: string, loot: string, friends: string, price?: string];
  catch: string;
  details: string;
  images: string[];
  pixelated?: boolean;
  video?: GuideClip;
  youtube?: string;
  offline?: boolean;
  party?: boolean;
  host?: boolean;
  combat: string;
  loot: string;
  group: string;
  shop: string;
};

export const LOOT_GAMES = {
  poe2: {
    title: "Path of Exile 2", steam: "2694490", usual: 0, ratings: [5, 4, 4],
    why: ["Dodge rolls, readable attacks and more than 150 bosses", "Skill gems you find, link and rebuild a character around", "Co-op for up to six", "Free since December 11, 2026. The shop sells stash space and looks"],
    catch: "150 GB of disk, and a connection even when you play alone",
    details: "About 150 GB. Out of early access since December 11, 2026",
    images: ["poe2-0", "poe2-1", "poe2-2"], video: TRAILERS.poe2,
    combat: "Deliberate, dodge and strike", loot: "Skill gems and gear", group: "Up to 6", shop: "Shop sells stash tabs and cosmetics",
  },
  poe: {
    title: "Path of Exile", slug: "path-of-exile", usual: 0, ratings: [3, 5, 4], party: true,
    why: ["One good gem link clears the room by accident", "Your skills are loot, and so is everything that changes them", "Parties of up to six, and a fresh start with every league", "Free. Stash tabs are the purchase you’ll actually want"],
    catch: "Improvised characters hit a wall. Bring a guide",
    details: "About 40 GB. Windows and Mac",
    images: ["poe-s0", "poe-s6", "poe-s9"], video: TRAILERS.poe,
    combat: "Fast, whole screens at once", loot: "Skill gems, crafting, trading", group: "Up to 6", shop: "Shop sells stash tabs and cosmetics",
  },
  warframe: {
    title: "Warframe", slug: "warframe", usual: 0, ratings: [4, 4, 4], party: true,
    why: ["Slide, bullet-jump and draw a bow halfway through a somersault", "Dozens of frames and a very long shopping list of parts", "Squads of four, or go alone", "Free. Platinum buys what you could also earn or trade for"],
    catch: "It’s a third-person shooter, and new gear takes real hours to build",
    details: "About 50 GB. Windows and Linux",
    images: ["war-0", "war-1", "war-3", "war-5"], video: TRAILERS.warframe,
    combat: "Third-person shooting, very fast", loot: "Blueprints, parts and mods", group: "Up to 4", shop: "Shop sells Platinum currency",
  },
  veloren: {
    title: "Veloren", slug: "veloren", usual: 0, ratings: [3, 2, 5], party: true, host: true,
    why: ["Timed dodges and heavy swings in third person", "Weapons assembled from parts you find", "Your own server, or a public one, across Windows, Mac and Linux", "Free, with no shop"],
    catch: "Still in development, with no written story to finish",
    details: "Open source, 1.6 GB. Windows, Mac and Linux",
    images: ["vel-cover", "vel-1"], youtube: "MciDefXh62A",
    combat: "Third-person, dodge and swing", loot: "Crafting from found parts", group: "As many as the server holds", shop: "No shop",
  },
  grim: {
    title: "Grim Dawn", steam: "219990", usual: 2499, ratings: [3, 4, 3], offline: true,
    why: ["Classic click-and-cleave with real weight", "Hundreds of unique items and two classes in one character", "Up to four players online or on a LAN"],
    catch: "Drab on purpose. The world ended and nobody tidied up",
    details: "On Steam",
    images: ["grimdawn-0", "grimdawn-3", "grimdawn-4"], video: TRAILERS.grimDawn,
    combat: "Classic isometric", loot: "Uniques, sets, crafting", group: "Up to 4", shop: "Expansions sold separately",
  },
  lastEpoch: {
    title: "Last Epoch", steam: "899770", usual: 3499, ratings: [4, 5, 3], offline: true,
    why: ["Every skill has its own tree, so the same spell can fight very differently", "Crafting that lets you steer an item toward what you want", "Parties of up to four"],
    catch: "Online and offline characters never meet. Choose carefully",
    details: "On Steam",
    images: ["lastepoch-0", "lastepoch-2", "lastepoch-4"], video: TRAILERS.lastEpoch,
    combat: "Isometric, build-driven", loot: "Targeted crafting", group: "Up to 4", shop: "Shop sells extras in game",
  },
  tl2: {
    title: "Torchlight II", steam: "200710", usual: 1999, ratings: [4, 3, 4], offline: true,
    why: ["Bright, bouncy and quick to the good part", "Loot by the bucket, and a pet to carry it to town", "Six players online or on a LAN, plus Workshop mods"],
    catch: "From 2012, and the endgame is thin next to Path of Exile",
    details: "On Steam",
    images: ["tl2-1", "tl2-3"], video: TRAILERS.torchlight2,
    combat: "Quick and cartoonish", loot: "Lots of it, all the time", group: "Up to 6", shop: "No shop",
  },
  d1: {
    title: "Diablo + Hellfire", slug: "diablo-hellfire", usual: 999, ratings: [3, 3, 2], offline: true, party: true,
    why: ["Slow and tense. A doorway is a tactical decision", "Few drops, so each good one matters", "Diablo has multiplayer. The original Hellfire doesn’t"],
    catch: "You walk. Everywhere. At walking speed",
    details: "On GOG, 1 GB",
    images: ["d1-1", "d1-0", "d1-2", "d1-3"], youtube: "Pw-cWPHZgZo",
    combat: "Slow, tactical, frightening", loot: "Rare drops, tiny bag", group: "Up to 4 (Diablo only)", shop: "No shop",
  },
  spd: {
    title: "Shattered Pixel Dungeon", slug: "shattered-pixel-dungeon", usual: 0, ratings: [1, 3, 0], offline: true,
    why: ["Turn-based, so fast fingers won’t save you", "Unidentified potions, cursed rings, no refunds", "Single-player only", "Free on PC, with no shop"],
    catch: "Dying ends the run, and you’ll die holding the good sword",
    details: "Open source, 60 MB. Windows, Mac and Linux",
    images: ["spd-1", "spd-0", "spd-2"], pixelated: true, youtube: "Yzoz4E8LxFc",
    combat: "Turn-based", loot: "Unidentified and risky", group: "1", shop: "No shop on PC",
  },
  titan: {
    title: "Titan Quest Anniversary", steam: "475150", usual: 1999, ratings: [3, 4, 3], offline: true,
    why: ["Classic click-and-cleave under blue skies", "Monsters drop the gear you saw them wearing", "Online co-op"],
    catch: "The opening hours are gentle to the point of a nap",
    details: "On Steam",
    images: ["tqae-0", "tqae-3"],
    combat: "Classic isometric", loot: "What they wear is what drops", group: "Online co-op", shop: "Expansions sold separately",
  },
} satisfies Record<string, LootGame>;

export type LootKey = keyof typeof LOOT_GAMES;
export const LOOT_KEYS = Object.keys(LOOT_GAMES) as LootKey[];

/** Combat, loot, friends and price, each 0 to 5. A sale ending lowers the price rating by itself. */
export function ratingsFor(game: LootGame, cents: number): number[] {
  const price = cents === 0 ? (game.shop.startsWith("No shop") ? 5 : 4) : cents <= 1000 ? 4 : cents <= 2000 ? 3 : 2;
  return [...game.ratings, price];
}

/** How well a game matches, as a percentage. Fuller globes count for more. */
export function matchScore(ratings: number[], wanted: number[]): number {
  const weights = wanted.map((level) => level * level);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!total) return 0;
  return Math.round((100 * ratings.reduce((sum, rating, i) => sum + rating * weights[i], 0)) / (5 * total));
}
