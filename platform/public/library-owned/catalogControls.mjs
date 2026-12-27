// These labels and predicates ship in both the web catalog and the Electron renderer.
export const catalogTitles = { games: "Games", editions: "Editions", mods: "Mods" };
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
