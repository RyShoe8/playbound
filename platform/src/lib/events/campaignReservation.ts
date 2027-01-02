import { capturePlan } from "./campaignFilePlans";
import { lookupPlans } from "./campaignLookupPlans";
import type { HostProbe } from "./campaignHostProbe";

// Use the format consumed by scripts/campaign-review.ts. Never put real account
// information, secrets or invented match data into a file served by the site.
type Layout = {
  sides: string[];
  perSide?: number;
  build?: string;
  map?: string;
  goal?: { objective: string; world?: string; baseline?: number | null; target?: number };
  sameMatch?: boolean;
};
function versus(a: string, b: string, perSide = 1): Layout {
  return { sides: [a,b], perSide };
}
const layouts = new Map<string, Layout>([
  ["battlefield-1943", { ...versus("1","2"), build: "0.4.8.14" }],
  ["beyond-all-reason", versus("0","1")],
  ["counter-strike-source", { ...versus("CT","TERRORIST",2), sameMatch:true }],
  ["dayz", { sides: ["squad"], perSide: 2, map: "dayzOffline.chernarusplus", goal: { objective: "" } }],
  ["dota-2", { ...versus("radiant","dire",5), map:"dota" }],
  ["dune-2000", versus("1","2")],
  ["f-e-a-r-platinum", versus("1","2")],
  ["freeciv", versus("1","2")],
  ["goldeneye-source", { ...versus("2","3"), build:"5.0.6", sameMatch:true }],
  ["hawken-hawkening", { ...versus("0","1"), goal:{ objective:"" } }],
  ["hypersomnia", { ...versus("1","2"), sameMatch:true }],
  ["league-of-legends", versus("100","200",5)],
  ["librecorsa", { sides:["driver"], perSide:2 }],
  ["minecraft", { sides:["squad"], perSide:2, goal:{ objective:"", world:"", baseline:null, target:2 } }],
  ["no-more-room-in-hell", { sides:["squad"], perSide:2, build:"1.1.5.0", goal:{ objective:"extract" }, sameMatch:true }],
  ["planetside-2", { sides:[""], perSide:2, goal:{ objective:"", world:"" } }],
  ["project-reality-bf2", versus("1","2")],
  ["quake-iii-arena", versus("red","blue")],
  ["rainbow-six-siege", versus("0","1",5)],
  ["red-eclipse", { ...versus("alpha","omega"), sameMatch:true }],
  ["sonic-robo-blast-2-kart", { ...versus("1","2"), build:"1.6", sameMatch:true }],
  ["star-wars-jedi-knight-ii", versus("red","blue")],
  ["star-wars-jedi-knight-jedi-academy", versus("red","blue")],
  ["swat-4-gold-edition", { sides:["squad"], perSide:2, build:"1.1", goal:{ objective:"" } }],
  ["team-fortress-2", { ...versus("Red","Blue",2), sameMatch:true }],
  ["teeworlds", { ...versus("red","blue"), build:"0.7.5" }],
  ["total-annihilation-commander-pack", versus("1","2")],
  ["unreal-tournament", versus("0","1")],
  ["zero-k", versus("0","1")],
]);

export function reservationDraft(game: string, edition: string, host?: HostProbe) {
  const layout = layouts.get(game);
  const supported = capturePlan(game)?.editions ?? (lookupPlans.has(game) ? ["official"] : []);
  if (!layout || !supported.includes(edition)) return;
  const version = host?.status === "Startup verified" && host.client === edition ? host.version : undefined;
  const roster = layout.sides.flatMap(side => Array.from({ length: layout.perSide ?? 1 }, () =>
    ({ account:"", id:"", team:side || "squad", side, bot:false })));
  return {
    sameMatch: !!layout.sameMatch,
    reservation: {
      game, edition, build:layout.build ?? version ?? "", map:layout.map ?? "",
      attempt:"", match:"", startedAfter:null, endedBy:null, roster,
      ...(layout.goal && {goal: { ...layout.goal }}),
      ...(game === "league-of-legends" && {region:""}),
      ...(game === "hypersomnia" && {serverPublicKey:""}),
    },
  };
}
