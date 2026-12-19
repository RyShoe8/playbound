import games from "../../../game-host/stagingGames.json";

// Trial installations belong in operator inventory. They must never inherit
// their base game's party, rotation or rental readiness.
export const stagingGames = games;
export const trialBySlug = new Map(games.map((game) => [game.slug, game]));
export const trialByProfile = new Map(
  games.map((game) => [game.game + ":" + (game.edition || "base"), game]),
);
export function trialFor(game: string, edition?: string | null) {
  return trialByProfile.get(game + ":" + (edition || "base"));
}
// Exact paid routes that passed isolated provisioning and public port leases.
// This never grants party or community eligibility to a parent game.
export const enrolledRentalKeys = ["unfortunate-spacemen:base","teeworlds:ddnet","rollercoaster-tycoon:openrct2","team-fortress-2:tf2-classified","alien-swarm:alien-swarm-reactive-drop"];
export function rentalTrial(game: string, edition?: string | null) {
  const key = game + ":" + (edition || "base");
  return enrolledRentalKeys.includes(key) ? trialByProfile.get(key) : undefined;
}
export function trialSampleKey(slug: string) {
  const trial = trialBySlug.get(slug);
  return trial ? trial.game + ":" + (trial.edition || "base") : slug + ":base";
}
