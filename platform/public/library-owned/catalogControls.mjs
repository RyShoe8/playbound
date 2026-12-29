// These labels and predicates ship in both the web catalog and the Electron renderer.
export const catalogTitles = { games: "Games", editions: "Editions", mods: "Mods" };
// Feature and price labels can still arrive from old catalog rows, store
// imports and bookmarked filters. Keep them out of the tag picker and payload.
const retiredTags = new Set([
  "multiplayer", "singleplayer", "mods", "mod support", "community content", "free to play",
  "deck building", "c++", "doom engine", "pirate", "freeware",
]);

export function isCatalogTag(value) {
  return typeof value === "string" && !retiredTags.has(value.trim().toLowerCase().replace(/[\s_-]+/g, " "));
}

export const ratingNames = [
  "No Chance", "Long Shot", "Might Chug", "Clears the Bar",
  "Game On", "Smooth Sailing", "Absolute Overkill",
];
export const storageRating = "Make Some Room";
export const unknownRating = "Need More Intel";
export const performanceLabel = "Performance on my PC";
export const performanceOptions = [
  ["", "Any"],
  ["minimum", ratingNames[3] + " or better"],
  ["recommended", ratingNames[4] + " or better"],
  ...[...ratingNames].reverse().map(name => [name, name]),
  [storageRating, storageRating],
  [unknownRating, unknownRating],
];
export function matchesPerformance(value, rating) {
  if (!value) return true;
  if (value === "minimum") return ratingNames.indexOf(rating) >= 3;
  if (value === "recommended") return ratingNames.indexOf(rating) >= 4;
  return (rating || unknownRating) === value;
}
export const profileHint = "Sign in and open the PlayBound launcher to sync your PC.";
export const ratingError = "Couldn’t check your PC. Try again.";
const numbers = new Intl.NumberFormat("en-US");
export function catalogCount(rows) {
  return new Set(rows.map(row => row.slug)).size;
}
export function formatCount(count) {
  return numbers.format(count);
}

// Editions share the same quick choices and account ownership rules on both clients.
export const editionShortcuts = [
  ["owned", "Owned Games"],
  ["multiplayer", "Multiplayer"],
  ["active", "Has players"],
  ["controller", "Controller"],
];

export function ownedBaseSlugs(entries = [], installed = []) {
  const owned = new Set();
  for (const row of entries) {
    if (row?.gameSlug && row.baseOwned === true) owned.add(row.gameSlug);
  }
  const base = key => !key || ["base", "default", "official", "__base__"].includes(key.trim().toLowerCase());
  for (const game of installed) {
    if (!game?.slug) continue;
    // The summary executable may point at a preferred standalone build.
    const builds = game.installedEditions?.length ? game.installedEditions : [game];
    if (builds.some(ed => ed?.exe && !ed.pending && base(ed.editionSlug))) owned.add(game.slug);
  }
  return owned;
}
