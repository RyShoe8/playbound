import type {HostingTierKey} from "./tier";

// Classify the edition independently. A resource-heavy mod need not move its base game.
// Treat startup-only readings as provisional. Keep unknown legacy profiles accessible.
const minimum:Record<string,HostingTierKey>={
  "unfortunate-spacemen:base":"pro",
  "monster-hunter-frontier:base":"extreme",
  "renegade-x:base":"extreme",
  "firestorm:base":"extreme",
  "arma-3:base":"extreme",
  "aneurism-iv:base":"extreme",
  "openra:base":"pro","openra:combined-arms":"pro","openra:tiberian-dawn-hd":"pro",
  "openra:crystallized-nexus":"pro","openra:ra2":"pro","openhv:base":"pro",
  "openarena:base":"pro","freedoom:zandronum":"pro","goldeneye-source:base":"pro",
  "freeciv:base":"pro","soldier-of-fortune-platinum-edition:base":"pro",
  "hypersomnia:base":"pro","barotrauma:base":"pro","core-keeper:base":"pro",
  "counter-strike-2:base":"pro","unturned:base":"pro","space-station-14:base":"pro",
  "valheim:base":"pro","project-zomboid:base":"pro",
  "supertuxkart:base":"extreme","unvanquished:base":"extreme","veloren:base":"extreme",
  "team-fortress-2:base":"extreme","team-fortress-2:open-fortress":"extreme",
  "wolfenstein-enemy-territory:base":"extreme","xonotic:base":"extreme",
  "7-days-to-die:base":"extreme","rust:base":"extreme","satisfactory:base":"extreme",
  "ark-survival-ascended:base":"extreme","ark-survival-evolved:base":"extreme",
  "palworld:base":"extreme","enshrouded:base":"extreme",
};
export function planForProfile(key:string):HostingTierKey{
  return Object.hasOwn(minimum,key)?minimum[key]:"basic";
}
export function planIncludes(plan:string,profile:string) {
  const levels=["basic","pro","extreme"];
  return levels.indexOf(plan)>=levels.indexOf(planForProfile(profile));
}
