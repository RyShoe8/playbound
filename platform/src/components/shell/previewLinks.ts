import type { NavIconName } from "./navIcons";
export const primaryLinks = [
  ["/", "Home", "home"],
  ["/discover", "Games", "games"],
  ["/library", "Library", "library"],
  ["/multiplayer", "Play together", "multiplayer"],
  ["/events", "Events", "events"],
] as const satisfies readonly (readonly [string, string, NavIconName])[];
export function activeDestination(path: string) {
  if (/^\/(games|editions|mods|deals)(\/|$)/.test(path)) return "/discover";
  if (/^\/(friends|party|parties|play-with-friends)(\/|$)/.test(path)) return "/multiplayer";
  return "/" + path.split("/")[1];
}
