import type { NavIconName } from "./navIcons";
export const primaryLinks = [
  ["/", "Home", "home"],
  ["/discover", "Games", "games"],
  ["/library", "Library", "library"],
  ["/multiplayer", "Play Together", "multiplayer"],
  ["/events", "Events", "events"],
] as const satisfies readonly (readonly [string, string, NavIconName])[];
export function activeDestination(path: string) {
  if (/^\/(games|editions|mods|deals)(\/|$)/.test(path)) return "/discover";
  if (/^\/(friends|party|parties)(\/|$)/.test(path)) return "/multiplayer";
  return "/" + path.split("/")[1];
}
/** The bar at the bottom of a phone. Parties and Events stay in the menu there. */
export const phoneLinks = [
  ["/", "Home", "home"],
  ["/discover", "Games", "games"],
  ["/friends", "Friends", "friends"],
  ["/library", "Library", "library"],
] as const satisfies readonly (readonly [string, string, NavIconName])[];
export function phoneDestination(path: string) {
  const place = activeDestination(path);
  return place === "/multiplayer" && !path.startsWith("/multiplayer") ? "/friends" : place;
}
