import { duelPlan } from "./campaignDuels";
import { routeFor, routeTemplates } from "./campaignRoutes";
import { seriesTemplates } from "./campaignFormats";
import { isTrial } from "../../../public/library-owned/campaignTrials.mjs";
import type { MissionCard } from "../../../public/library-owned/campaignSamples.mjs";

// Only these shipped test scorecards have dedicated machine-readable fixtures.
// This is a compatibility list, not an enrollment mechanism for new campaigns.
const existingChecks = new Map([
  ["dayz","DayZ admin log"], ["goldeneye-source","GoldenEye final team rounds"],
  ["sonic-robo-blast-2-kart","SRB2Kart finish times"], ["unreal-tournament","UT 469 flag captures"],
  ["swat-4-gold-edition","SWAT 4 mission report"], ["star-wars-jedi-knight-jedi-academy","OpenJK score log"],
  ["total-annihilation-commander-pack","Open Annihilation replay"], ["minecraft","Java advancement snapshots"],
  ["project-reality-bf2","Tracker replay"], ["dune-2000","Paired CnCNet reports"],
  ["no-more-room-in-hell","Source extraction events"],
]);

const hosted = new Map([
  ["factorio","series-factorio"],["mindustry","series-mindustry"],
  ["openra","northline"],["wolfenstein-enemy-territory","dead-letter"],
]);

export function automaticCard(card:Pick<MissionCard,"slug"|"key">) {
  const {slug,key}=card;
  if(isTrial(card))return false;
  return !!key && (hosted.get(slug)===key || duelPlan(slug)?.template.key===key ||
    routeFor(key)?.slug===slug || (slug==="valorant" && key==="series-valorant"));
}

export function managedCard(card:MissionCard) {
  if(!isTrial(card))return automaticCard(card);
  return existingChecks.has(card.slug) && seriesTemplates.some(t=>t.gameSlug===card.slug &&
    t.key===card.key && t.editions.includes(card.edition??"official"));
}

// Technical assessments and a generic export schema do not establish a reader.
// Keep evidence collection separate from the game's current readiness.
export function scoringPath(slug:string) {
  if(duelPlan(slug))return {kind:"automatic",capture:"Hosted duel"} as const;
  if(hosted.has(slug) || routeTemplates.some(t=>t.gameSlug===slug))
    return {kind:"automatic",capture:"Hosted campaign"} as const;
  if(slug==="valorant")return {kind:"automatic",capture:"Riot Sign On and match API"} as const;
  if(slug==="dota-2" || slug==="league-of-legends")
    return {kind:"lookup",capture:slug==="dota-2"?"OpenDota match API":"Riot Match V5"} as const;
  if(slug==="hawken-hawkening")return {kind:"lookup",capture:"Hawakening team match history"} as const;
  if(slug==="battlefield-1943")return {kind:"file",capture:"Reborn 0.4.8.14 round log and separate name map"} as const;
  if(slug==="f-e-a-r-platinum")return {kind:"file",capture:"Combat Evolved scoreboard excerpt"} as const;
  if(slug==="planetside-2")return {kind:"file",capture:"Census facility control and squad captures"} as const;
  if(slug==="hypersomnia")return {kind:"file",capture:"Signed two-team tournament final"} as const;
  if(slug==="rainbow-six-siege")return {kind:"file",capture:"Siege custom Bomb replay (regulation only)"} as const;
  if(slug==="librecorsa")return {kind:"file",capture:"Final private race JSON and independent grid (review only)"} as const;
  if(slug==="zero-k")return {kind:"file",capture:"Zero-K duel report with winners and .sdfz replay (review only)"} as const;
  if(slug==="beyond-all-reason")return {kind:"file",capture:"BAR duel JSON and .sdfz replay (review only)"} as const;
  if(slug==="freeciv")return {kind:"file",capture:"Freeciv endgame packets and observed player assignments (review only)"} as const;
  if(slug==="teeworlds")return {kind:"file",capture:"Teeworlds 0.7.5 server snapshot and roster log (review only)"} as const;
  if(slug==="star-wars-jedi-knight-ii")return {kind:"file",capture:"Outcast team game log and observed client slots (review only)"} as const;
  if(slug==="quake-iii-arena")return {kind:"file",capture:"Baseq3 team log and observed client slots (review only)"} as const;
  const file=existingChecks.get(slug) ?? (slug==="red-eclipse"?"Match history file":
    ["team-fortress-2","counter-strike-source"].includes(slug)?"Final server log":undefined);
  if(file)return {kind:"file",capture:file} as const;
  return {kind:"none",capture:seriesTemplates.some(t=>t.gameSlug===slug)?"Needs server export":"No reader"} as const;
}
