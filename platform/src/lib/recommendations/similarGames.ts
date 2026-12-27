/**
 * The engine behind "More Like This".
 *
 * Every pair of games gets a score from several independent signals:
 *
 *   - what they are about, from TF-IDF over their full descriptions
 *   - the ideas they share (concepts.ts), read from that same writing
 *   - genres and tags, where rare ones count for more than "Action" or "Indie"
 *   - how they are played: alone, together, on one couch, in a crowd
 *   - explicit links: one names the other, they are compared or listed as
 *     alternatives by an editor, or they name the same games as influences
 *   - what the same people keep in their libraries, once enough of them agree
 *
 * The list is then re-ranked so six cards are not six copies of one idea, and
 * every game is guaranteed a place on at least one other page, so crawlers
 * and players can reach the whole catalog by following recommendations.
 *
 * Pure: no database or Next imports. similarGames.server.ts supplies data.
 */
import type { Game } from "@/lib/data/types";
import { CONCEPTS } from "./concepts";

export type RecommendationGame = Pick<Game, "slug" | "title" | "genres" | "tags"> &
  Partial<Pick<Game,
    "tagline" | "description" | "longDescription" | "whyWePickedIt" | "thatOneThing" | "bestFor" |
    "features" | "comparableTo" | "developerSlug" | "releaseYear" | "maxPlayers" | "aliases" | "engine"
  >>;

export interface SimilarGame {
  slug: string;
  /** What the two have in common, ready to show on the card. Empty when that is only a genre. */
  reason: string;
}

export interface SimilarOptions {
  /** Groups of slugs an editor has put side by side. */
  curated?: string[][];
  /** Library overlap between two games, 0 to 1, keyed by `pairKey`. */
  coPlay?: ReadonlyMap<string, number>;
  /** How many to keep per game. The page shows the first `CARDS`. */
  limit?: number;
}

export const CARDS = 6;

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Tags and features that describe the shop shelf, not the game. */
const SHELF = new Set([
  "indie", "classic", "retro", "free to play", "f2p", "open source", "early access", "mods", "mod support",
  "controller support", "playbound controller support", "browser", "browser game", "browser playable", "cross-platform",
  "drm-free", "fan game", "fangame", "steam deck", "playable", "live service", "community content", "2d", "online",
  "singleplayer", "multiplayer", "workshop", "remake", "achievements", "leaderboards", "mobile", "no ads", "lan",
]);

/** One spelling per idea, so "Beat 'Em Up" and "Shmup" meet their twins. */
const CANONICAL: Record<string, string> = {
  "mmo": "MMO", "mmorpg": "MMO", "star wars": "Star Wars", "neo geo": "Neo Geo", "wwii": "World War II", "shmup": "Shoot 'em up", "shoot 'em up": "Shoot 'em up",
  "beat 'em up": "Beat 'em up", "run and gun": "Run and gun", "class shooter": "Class-based teams",
  "class-based": "Class-based teams", "2d fighter": "One-on-one fighting", "fighting": "One-on-one fighting",
  "kart": "Kart racing", "soccer": "Soccer", "space sim": "Space dogfights", "flight sim": "Flight sim",
  "flight": "Flight sim", "trading": "Space trading", "pirates": "Pirates", "pirate": "Pirates", "naval combat": "Naval combat", "sailing": "Naval combat",
  "roguelite": "Roguelike runs", "roguelike": "Roguelike runs", "permadeath": "Roguelike runs", "stealth": "Stealth",
  "twin stick": "Twin-stick shooting", "top-down shooter": "Twin-stick shooting", "bullet hell": "Shoot 'em up",
  "rally": "Rally driving", "pinball": "Pinball tables", "party": "Party games", "party game": "Party games",
  "superhero": "Superheroes", "anime": "Anime style", "voxel": "Voxel worlds", "cozy": "Cozy life sim", "life sim": "Cozy life sim",
  "arena shooter": "Arena shooter", "deathmatch": "Arena shooter", "retro fps": "Retro shooter", "turn-based": "Turn-based tactics",
  "base building": "Base building RTS", "4x": "4X empire building", "dungeon crawler": "Dungeon crawling",
  "looter shooter": "Looter shooter", "hero shooter": "Hero shooter", "tactical": "Tactical play", "world war ii": "World War II",
  "historical": "Historical", "deck builder": "Card battling", "social deduction": "Social deduction", "tower defense": "Tower defense",
  "comedy": "Comedy", "crafting": "Survival crafting", "space trading": "Space trading", "space combat": "Space dogfights",
  "total conversion": "Total conversion", "puzzle": "Puzzles", "idle": "Idle progress", "sci-fi": "Sci-fi", "battle royale": "Battle royale",
};

/** Broad genres that other genres belong to. */
const PARENT: Record<string, string> = { FPS: "Shooter", RTS: "Strategy", "Tower Defense": "Strategy", MOBA: "Strategy", "Deck Builder": "Strategy" };

const STOP = new Set((
  "a about above after again against all almost along already also although always am among an and another any anyone anything are around as at away " +
  "back be became because become been before behind being below best better between beyond big both bring but by call came can cannot come could did " +
  "different do does doing done down during each either else end enough especially even ever every everyone everything far feel few find first for free from full further " +
  "game games gameplay gamer gaming gets get getting give given go goes going good got great had has have having he her here his hold how however i if in including inside instead into is it its " +
  "itself just keep kind know last later least leave less let lets like little long look looks lot made make makes making many matter matters may me mean means might mode modes more most " +
  "much must my need needs never new next no nor not nothing now of off often old on once one ones only onto or original other others our out over own part people perhaps " +
  "place play played player players playing plays point possible probably put quite rather really release released remain right run said same see seem several she should show side since small so some someone " +
  "something sometimes soon still such take takes than that the their them themselves then there these they thing things this those though three through time times to together too " +
  "toward try turn turns two under until up upon us use used uses using usually version very via want was way we well went were what when where whether which while who whole whose why will with within " +
  "without work works world would year years yet you your yours yourself playbound launcher windows mac linux steam gog pc support supports online install download community project"
).split(" "));

const stem = (word: string) =>
  word.length > 4 ? word.replace(/(ies)$/, "y").replace(/(?<=[a-z]{3})(ing|ers?|ed|es|s|ly)$/, "") : word;

function words(text: string): string[] {
  return text.toLowerCase().normalize("NFKD").replace(/[’']s\b/g, "").match(/[a-z][a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
}

type Vector = Map<string, number>;

function add(vector: Vector, key: string, amount: number) {
  vector.set(key, (vector.get(key) ?? 0) + amount);
}

/** Scale to length one, so a dot product is the cosine. */
function normalize(vector: Vector): Vector {
  let sum = 0;
  for (const value of vector.values()) sum += value * value;
  if (!sum) return vector;
  const length = Math.sqrt(sum);
  for (const [key, value] of vector) vector.set(key, value / length);
  return vector;
}

/** Cosine of every pair at once, walking each word's list of games instead of each pair's words. */
function cosines(vectors: Vector[]): Float64Array[] {
  const uses = new Map<string, { game: number; value: number }[]>();
  vectors.forEach((vector, game) => {
    for (const [key, value] of vector) {
      const list = uses.get(key);
      if (list) list.push({ game, value }); else uses.set(key, [{ game, value }]);
    }
  });
  // The scoring loop reads each pair once, with the higher index first.
  // Store just that triangle and skip self-comparisons.
  const table = vectors.map((_, index) => new Float64Array(index));
  for (const list of uses.values()) {
    for (let i = 1; i < list.length; i++) {
      const a = list[i];
      const row = table[a.game];
      for (let j = 0; j < i; j++) {
        const b = list[j];
        row[b.game] += a.value * b.value;
      }
    }
  }
  return table;
}

/** Weight each entry by how unusual it is across the catalog. */
function weighByRarity(vectors: Vector[], { minimum = 1 } = {}): Vector[] {
  const seen = new Map<string, number>();
  for (const vector of vectors) for (const key of vector.keys()) add(seen, key, 1);
  const total = vectors.length;
  return vectors.map(vector => {
    const out: Vector = new Map();
    for (const [key, value] of vector) {
      const count = seen.get(key)!;
      // A word only one game uses can't connect it to anything.
      if (count < minimum) continue;
      out.set(key, value * Math.log((total + 1) / (count + 0.5)));
    }
    return normalize(out);
  });
}

function textVector(game: RecommendationGame): Vector {
  const own = new Set(words(game.title).map(stem));
  const vector: Vector = new Map();
  const read = (text: string | undefined, weight: number) => {
    let previous = "";
    for (const word of words(text ?? "")) {
      if (STOP.has(word)) { previous = ""; continue; }
      const key = stem(word);
      // Its own name says nothing about what it resembles.
      if (own.has(key)) { previous = ""; continue; }
      add(vector, key, weight);
      if (previous) add(vector, `${previous} ${key}`, weight);
      previous = key;
    }
  };
  read(game.description, 3);
  read(game.tagline, 2);
  read((game.bestFor ?? []).join(". "), 2);
  read(game.thatOneThing, 1.5);
  read(game.whyWePickedIt, 1);
  read(game.longDescription, 1);
  for (const [key, value] of vector) vector.set(key, 1 + Math.log(Math.max(1, value)));
  return vector;
}

/** Concepts the writing dwells on, plus the catalog's own descriptive tags. */
function traitVector(game: RecommendationGame): Vector {
  const vector: Vector = new Map();
  // Short fields say what a game is; the long read also mentions what it isn't.
  const short = [game.title, game.tagline, game.description, ...(game.bestFor ?? [])].filter(Boolean).join("\n").toLowerCase();
  const long = [game.longDescription, game.whyWePickedIt, game.thatOneThing].filter(Boolean).join("\n").toLowerCase();
  for (const { label, match } of CONCEPTS) {
    const strong = (short.match(match) ?? []).length;
    const weak = (long.match(match) ?? []).length;
    if (strong) vector.set(label, 1);
    else if (weak >= 3) vector.set(label, Math.min(0.8, 0.2 + 0.1 * weak));
  }
  // Worth sharing, but never the main reason two games are alike.
  for (const [label, match] of EXTRAS) if ((game.features ?? []).concat(game.tags).some(item => match.test(item))) vector.set(label, 0.4);
  for (const raw of [...game.tags, ...game.genres]) {
    if (EXTRAS.some(([, match]) => match.test(raw))) continue;
    const key = raw.toLowerCase();
    if (CANONICAL[key]) vector.set(CANONICAL[key], 1);
    else if (!SHELF.has(key) && !game.genres.includes(raw as never)) vector.set(titled(raw), 1);
  }
  return vector;
}

const EXTRAS: [string, RegExp][] = [["Couch co-op", /couch/i], ["Split-screen", /split.?screen/i], ["Hotseat", /hotseat/i], ["Level editor", /(level|map|mission|track|table) editor/i]];

const titled = (label: string) => label.charAt(0) + label.slice(1).replace(/\b[A-Z][a-z]+\b/g, word => word.toLowerCase());

function genreVector(game: RecommendationGame): Vector {
  const vector: Vector = new Map();
  for (const genre of game.genres) {
    vector.set(genre, 1);
    const parent = PARENT[genre];
    if (parent && !vector.has(parent)) vector.set(parent, 0.6);
  }
  return vector;
}

/** Who you play with. Two solo adventures suit the same evening. */
function socialSet(game: RecommendationGame): Set<string> {
  const text = [...(game.features ?? []), ...game.tags, ...game.genres].join("|").toLowerCase();
  const set = new Set<string>();
  if (/single|story|campaign/.test(text)) set.add("solo");
  if (/co-?op/.test(text)) set.add("co-op");
  if (/split|couch|hotseat|local multi|shared/.test(text)) set.add("couch");
  if (/mmo/.test(text) || (game.maxPlayers ?? 0) > 100) set.add("crowd");
  if (/ranked|competitive|pvp|esports|ladder/.test(text)) set.add("versus");
  if (/multiplayer|dedicated|cross-play/.test(text)) set.add("online");
  return set;
}

function overlap<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared++;
  return shared / (a.size + b.size - shared);
}

const plain = (text: string) => ` ${words(text).join(" ")} `;

/** "Thief Gold" and "Thief II: The Metal Age" are one series. */
function seriesOf(title: string): string {
  // "Star Wars" is a setting shared by many series.
  const before = title.toLowerCase().normalize("NFKD").replace(/^star wars[:\s]+/, "").replace(/^(the|a) /, "").split(/[:(–—]| - /)[0];
  const parts = (before.match(/[a-z0-9']+/g) ?? []).filter(word => !/^(\d+|i{1,3}|iv|v|vi{0,3}|gold|platinum|classic|complete|remastered|enhanced|remake|edition|anthology|saga|online)$/.test(word));
  // "League of" is not a name yet.
  return parts.slice(0, /^(of|the)$/.test(parts[1]) ? 3 : 2).join(" ");
}

/**
 * Rank every game against every other. One pass over the whole catalog, since
 * rarity and the "everyone gets linked" rule both need all of it.
 */
export function rankSimilarGames(games: RecommendationGame[], options: SimilarOptions = {}): Record<string, SimilarGame[]> {
  const limit = options.limit ?? 30;
  const count = games.length;
  const text = weighByRarity(games.map(textVector), { minimum: 2 });
  const traits = weighByRarity(games.map(traitVector));
  const genres = weighByRarity(games.map(genreVector));
  const sameWords = cosines(text);
  const sameTraits = cosines(traits);
  const sameGenres = cosines(genres);
  const social = games.map(socialSet);
  const series = games.map(game => seriesOf(game.title));
  const prose = games.map(game => plain([game.description, game.longDescription, game.whyWePickedIt, game.thatOneThing].filter(Boolean).join(" ")));
  // One-word names are too often ordinary words ("Rust", "Fountains") to look for in prose.
  const names = games.map(game => [game.title, ...(game.aliases ?? [])].map(plain).filter(name => name.trim().split(" ").length > 1 || name.trim().length > 8));
  const influences = games.map(game => new Set((game.comparableTo ?? []).map(name => name.trim().toLowerCase())));

  const curated = new Map<string, number>();
  for (const group of options.curated ?? []) {
    // A pair chosen on its own says more than two entries on a list of ten.
    const strength = group.length <= 2 ? 1 : 0.7;
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const key = pairKey(group[i], group[j]);
      curated.set(key, Math.max(curated.get(key) ?? 0, strength));
    }
  }

  const titles = games.map(game => game.title.toLowerCase());
  const mentions = (a: number, b: number) => names[b].some(name => prose[a].includes(name)) || influences[a].has(titles[b]);

  const scores = games.map(() => new Float64Array(count));
  const content = games.map(() => new Float64Array(count));
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
    const key = pairKey(games[a].slug, games[b].slug);
    const alike =
      0.36 * Math.min(1, sameWords[b][a] / 0.22) +
      0.32 * Math.min(1, sameTraits[b][a] / 0.7) +
      0.22 * sameGenres[b][a] +
      0.06 * overlap(social[a], social[b]) +
      0.04 * Math.exp(-Math.abs((games[a].releaseYear ?? 2010) - (games[b].releaseYear ?? 2010)) / 8);
    const linked =
      (mentions(a, b) || mentions(b, a) ? 0.14 : 0) +
      0.16 * (curated.get(key) ?? 0) +
      0.1 * overlap(influences[a], influences[b]) +
      (series[a] && series[a] === series[b] ? 0.12 : 0) +
      (games[a].developerSlug && games[a].developerSlug === games[b].developerSlug ? 0.05 : 0) +
      0.2 * (options.coPlay?.get(key) ?? 0);
    content[a][b] = content[b][a] = alike;
    scores[a][b] = scores[b][a] = alike + linked;
  }

  const lists = games.map((_, self) => diversify(self, scores[self], content, games, limit));
  linkEveryGame(lists, scores);

  const result: Record<string, SimilarGame[]> = {};
  games.forEach((game, self) => {
    result[game.slug] = lists[self].map(other => ({
      slug: games[other].slug,
      reason: reasonFor(games[self], games[other], traits[self], traits[other], genres[self], genres[other], series[self] === series[other]),
    }));
  });
  return result;
}

/** Best first, but a card that repeats the ones before it gives way to a fresh angle. */
function diversify(self: number, score: Float64Array, content: Float64Array[], games: RecommendationGame[], limit: number): number[] {
  const pool = games.map((_, i) => i).filter(i => i !== self && score[i] > 0)
    .sort((a, b) => score[b] - score[a] || games[a].slug.localeCompare(games[b].slug)).slice(0, limit * 2);
  const picked: number[] = [];
  while (picked.length < Math.min(CARDS, limit) && pool.length) {
    let best = 0;
    let bestValue = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      let repeat = 0;
      for (const other of picked) repeat = Math.max(repeat, content[pool[i]][other]);
      const value = score[pool[i]] - 0.06 * repeat;
      if (value > bestValue) { best = i; bestValue = value; }
    }
    picked.push(...pool.splice(best, 1));
  }
  // The diversity penalty only applies to the visible cards. The rest of
  // the pool is already in descending score order, with ties broken by slug.
  return picked.concat(pool.slice(0, Math.max(0, limit - picked.length)));
}

/**
 * Give every game a card on some other page. A game nobody links to takes one
 * of the last three cards on the page where it fits best, never pushing out a game that
 * depends on that card itself.
 */
function linkEveryGame(lists: number[][], scores: Float64Array[]) {
  const incoming = new Array<number>(lists.length).fill(0);
  for (const list of lists) for (const other of list.slice(0, CARDS)) incoming[other]++;
  const placed = new Set<number>();
  for (let orphan = 0; orphan < lists.length; orphan++) {
    if (incoming[orphan]) continue;
    let host = -1;
    let slot = -1;
    let bestLoss = Infinity;
    for (let page = 0; page < lists.length; page++) {
      if (page === orphan || lists[page].length < 2) continue;
      if (placed.has(page)) continue;
      const end = Math.min(CARDS, lists[page].length);
      for (let place = Math.max(1, end - 3); place < end; place++) {
        const current = lists[page][place];
        if (incoming[current] < 2) continue;
        // A close match matters more than how little the page gives up.
        const loss = scores[page][current] - 2 * scores[page][orphan];
        if (loss < bestLoss) { bestLoss = loss; host = page; slot = place; }
      }
    }
    if (host < 0) continue;
    const list = lists[host];
    const replaced = list[slot];
    const already = list.indexOf(orphan);
    if (already >= 0) list.splice(already, 1);
    list[slot] = orphan;
    list.splice(CARDS, 0, replaced);
    incoming[replaced]--;
    incoming[orphan]++;
    placed.add(host);
  }
}

/** The one or two most telling things two games share. */
function reasonFor(
  a: RecommendationGame, b: RecommendationGame, traitsA: Vector, traitsB: Vector, genresA: Vector, genresB: Vector, sameSeries: boolean,
): string {
  const shared = [...traitsA].filter(([key]) => traitsB.has(key))
    .map(([key, value]) => ({ key, value: value * traitsB.get(key)! }))
    .sort((x, y) => y.value - x.value || x.key.localeCompare(y.key)).map(item => item.key);
  const common = [...genresA].filter(([key]) => !CANONICAL[key.toLowerCase()] && genresB.has(key) && b.genres.includes(key as never) && a.genres.includes(key as never))
    .sort((x, y) => y[1] - x[1]).map(([key]) => key as string);
  const parts: string[] = [];
  if (sameSeries) parts.push("Same series");
  // The card already lists its genres, so a genre alone explains nothing.
  if (!parts.length && !shared.length) return "";
  for (const label of [...shared, ...common]) {
    if (parts.length === 2) break;
    const known = parts.join(" ").toLowerCase();
    if (!known.includes(label.toLowerCase()) && !parts.some(part => label.toLowerCase().includes(part.toLowerCase()))) parts.push(label);
  }
  return parts.join(" · ");
}
