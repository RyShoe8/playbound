import {routeTemplates} from "./campaignRoutes";
import {seriesTemplates} from "./campaignFormats";
import {duelTemplates} from "./campaignDuelStories";
// Authored per game and edition. Keep published versions append-only. A reader
// for an exact build remains mandatory. A template never grants stats access.
export type CampaignTemplate = {
  key:string; version:number; gameSlug:string; editions:readonly string[];
  name:string; summary:string; chapters:readonly {name:string;briefing:string}[];
  presentation:{theme:"operations"|"standard"|"signals";section:string;next:string;log:string;stats:string;art:"cover"|"screenshot";screenshotIndex?:number};
  // Only real reported metrics feed the narrative.
  dispatch:(map:string,winner:string|null)=>string;
  leader:(name:string,count:number)=>string;
  losses:(name:string,count:number)=>string;
};
const authored:readonly CampaignTemplate[]=[
  {
    key:"dead-letter",version:1,gameSlug:"wolfenstein-enemy-territory",editions:["et-legacy"],
    name:"Dead Letter",summary:"An intercepted manifest. Two squads. Five chances to make the other side wish they’d left the mail alone.",
    presentation:{theme:"signals",section:"Signals office",next:"Next mission",log:"After-action reports",stats:"Squad report",art:"screenshot",screenshotIndex:1},
    chapters:[
      {name:"Oasis",briefing:"A courier made it through the old city. The rest of the convoy won’t. Allied engineers need to blow both anti-tank guns. Axis defenders only have to keep one standing."},
      {name:"Battery",briefing:"The courier’s papers put a coastal gun squarely in the convoy’s path. Build the assault ramp or find another way inside. The Allies need dynamite on the gun controls."},
      {name:"Gold Rush",briefing:"There’s a bank on the manifest. Funny place to keep military supplies. Repair the tank, blow the doors and get both gold crates out by truck. Axis engineers, keep those barriers up."},
      {name:"Radar",briefing:"Somebody knew exactly when that truck was due. Steal both radar components and get them back to the truck. Defenders, watch the return route."},
      {name:"Fuel Dump",briefing:"The last address is a fuel depot across the river. The Allies need a tank across the bridge and an engineer inside the perimeter. One good defense here can bury the whole operation."}
    ],
    dispatch:(map,winner)=>winner ? winner+" secured "+map+"." : "Neither squad could settle "+map+".",
    leader:(name,count)=>name+" led the field with "+count+(count===1?" kill.":" kills."),
    losses:(name,count)=>name+" had a rough shift with "+count+(count===1?" death.":" deaths."),
  },
  {
    key:"northline",version:1,gameSlug:"openra",editions:["official"],
    name:"Northline",summary:"Five nights. One rail line through the mountains. Keep the trains moving, or make sure they never leave the yard.",
    presentation:{theme:"operations",section:"Operations desk",next:"Next mission",log:"Field reports",stats:"Battle report",art:"screenshot",screenshotIndex:0},
    chapters:[
      {name:"Beacon Hill",briefing:"The ridge overlooks the rail yard. Get eyes on it before the first train arrives."},
      {name:"The rail crossing",briefing:"The road crosses the line just south of the bridge. Leave enough armor in reserve to get back across."},
      {name:"East of the river",briefing:"Two crossings, one convoy. The long way round looks quiet. That’s what worries us."},
      {name:"The last fuel depot",briefing:"Both columns are running on fumes. Even an empty fuel truck makes a convincing decoy."},
      {name:"Wintergate",briefing:"The last train is due before dawn. Whoever holds the approach gets the final word."}
    ],
    dispatch:(map,winner)=>winner ? winner+" took "+map+"." : "Neither side broke the deadlock at "+map+".",
    leader:(name,count)=>name+" led the attack with "+count+" confirmed "+(count===1?"kill.":"kills."),
    losses:(name,count)=>name+" took the heaviest losses, with "+count+" "+(count===1?"unit":"units")+" lost.",
  }
];
export const campaignTemplates:readonly CampaignTemplate[]=[...authored,...seriesTemplates,...routeTemplates,...duelTemplates,{
  ...authored.find(t=>t.key==="northline")!,key:"northline-duel",
  chapters:[
    {name:"Blitz",briefing:"The first train leaves at dawn. Move fast enough to catch the other commander counting ore trucks."},
    {name:"Sidestep",briefing:"There’s a gap in the patrols. Send a scout wide before committing the tanks. If the road looks empty, check it twice."},
    {name:"Ore Lord",briefing:"The rail line is hungry. Protect the harvesters keeping your armor in the field and see what happens when the other side loses theirs."},
    {name:"Behind the Veil",briefing:"The last report put an enemy column somewhere beyond the tracks. Find out what they’re building before it comes looking for you."},
    {name:"Pitfight",briefing:"One train left. Two commanders with a ticket. The last stretch of the line belongs to whoever can still field an army."}
  ]
}];
export function campaignTemplate(gameSlug:string,editionSlug:string,ref:{key:string;version:number}){
  const match=campaignTemplates.find(t=>t.key===ref.key && t.version===ref.version &&
    t.gameSlug===gameSlug && t.editions.includes(editionSlug));
  if(!match)throw Error("No campaign template for this game, edition and version");
  return match;
}

// Use the same curated game artwork in both clients. An organizer may edit
// the copy but cannot point another player's launcher at an arbitrary URL.
export function campaignArtwork(
  presentation: CampaignTemplate["presentation"],
  screenshots?: readonly string[] | null,
  cover?: string | null
) {
  const valid = (url:unknown): url is string => typeof url === "string" && /^https:\/\//i.test(url);
  if (presentation.art === "screenshot" && screenshots?.length) {
    const selected = screenshots[presentation.screenshotIndex ?? 0];
    if (valid(selected)) return selected;
    const another = screenshots.find(valid);
    if (another) return another;
  }
  return valid(cover) ? cover : undefined;
}
