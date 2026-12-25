import type { Campaign } from "./campaign";
import type { CampaignTemplate } from "./campaignTemplates";

type Story = Pick<CampaignTemplate, "summary" | "chapters" | "presentation" | "dispatch">;

export const operations = {
  "project-reality-bf2": {
    summary: "Three fights over a supply route. The drivers have started taking bets on who gets the trucks home.",
    presentation: {theme:"operations",section:"Convoy orders",next:"Next sector",log:"Radio traffic",stats:"Ticket count",art:"screenshot"},
    chapters: [
      {name:"The missing truck",briefing:"The lead truck missed its check-in. Get a rally down before you go looking for it. Fight over the active flags and finish with more tickets than the other side."},
      {name:"A very short detour",briefing:"The alternate route goes right through their position. Keep the medic alive, hold the flag and make them spend tickets getting it back. A wrecked transport is an expensive shortcut."},
      {name:"Last vehicle out",briefing:"The drivers want one road home. Give them one. Call out the armor, keep the supply run moving and watch the ticket count. The last few revives could settle the whole route."},
    ],
    dispatch: (chapter,winner)=>winner ? winner+" held the road at the end of "+chapter+"." : chapter+" ended with the road still in dispute.",
  },
  "dune-2000": {
    summary:"Two commanders have laid claim to the same spice field. Both brought paperwork. One brought a tank.",
    presentation:{theme:"signals",section:"House orders",next:"Next contract",log:"Spice reports",stats:"House victories",art:"cover"},
    chapters:[
      {name:"The survey crew",briefing:"Your surveyors just found a second set of flags in the sand. Get the first refinery running and put scouts on the other harvester’s route. Win the duel to claim the field."},
      {name:"Freight charges",briefing:"Somebody put a bounty on your carryalls. Send the first attack wide, hit their economy and keep your own harvesters working. Only a victory or a surrender settles the contract."},
      {name:"Transfer of power",briefing:"The contract changes hands at dusk. Give the turrets something to shoot at while a second force takes out the wind traps. Finish the job before the lights come back on."},
    ],
    dispatch:(chapter,winner)=>winner ? winner+" took the contract for "+chapter+"." : "Both claims to "+chapter+" remain open.",
  },
  "no-more-room-in-hell": {
    summary:"The voice on the emergency frequency knows your street. Get somebody out alive to find out how.",
    presentation:{theme:"signals",section:"Emergency broadcast",next:"Next pickup",log:"Rescue log",stats:"Extractions",art:"screenshot"},
    chapters:[
      {name:"Is anybody there?",briefing:"Somebody on the radio just read out your address. Follow the map objectives, share the ammunition and get at least one of you to the pickup alive."},
      {name:"Please hold",briefing:"Dispatch put you on hold. The dead didn’t. Keep a way back to the group, carry a spare bandage and get at least one survivor aboard when the rescue arrives."},
      {name:"One more stop",briefing:"The driver has enough fuel for one more stop. Save a few rounds for the run back. Get at least one person out before the pickup leaves."},
    ],
    dispatch:(chapter,winner)=>winner ? "Dispatch logged a pickup for "+chapter+"." : "Nobody made the pickup for "+chapter+".",
  },
} satisfies Record<string,Story>;

export function hasOperation(game:string): game is keyof typeof operations {
  return Object.hasOwn(operations,game);
}

const orders = {
  "project-reality-bf2": {
    sender:"Convoy control", goal:"Finish conquest with the most tickets left.",
    steps:[
      ["Set a rally off the main road.","Locate the active flags.","Keep a medic within reach of the lead squad."],
      ["Mark the approach to the flag.","Send supplies before the defense runs dry.","Keep the transport out of the line of fire."],
      ["Call out enemy vehicles.","Protect the supply route.","Wait for revives when tickets run low."],
    ],
    tip:"A squad transfer is fine. Stay with your assigned faction for the whole round.",
    rule:"The final ticket count decides each chapter. A tie gives neither side a win.",
  },
  "dune-2000": {
    sender:"Spice exchange", goal:"Win a head-to-head battle with your assigned opponent.",
    steps:[
      ["Power your refinery.","Scout the closest spice field.","Find the enemy harvester’s way home."],
      ["Screen your harvesters.","Draw the defenders away.","Attack the unguarded refinery."],
      ["Locate the wind traps.","Draw fire away from your strike force.","Hit the power grid before the final assault."],
    ],
    tip:"A harvester sitting outside a full refinery makes a very expensive roadblock.",
    rule:"Each duel counts once. Both accounts must report the same result. A connection loss leaves the duel unsettled.",
  },
  "no-more-room-in-hell": {
    sender:"Channel 9", goal:"Get at least one member of the group out alive.",
    steps:[
      ["Check the first map objective.","Divide up ammunition by weapon.","Move together when extraction opens."],
      ["Find the next objective.","Keep a bandage for the return trip.","Call the pickup location to the group."],
      ["Save ammunition for the escape.","Cover the slowest survivor.","Board before the rescue window closes."],
    ],
    tip:"Tell the group what caliber you need. Somebody is probably carrying a pocketful of the wrong ammunition.",
    rule:"One rescue earns the chapter for everyone. An empty pickup counts as a miss.",
  },
};

export function operationMission(c:Campaign,viewer?:string|null){
  const game=c.gameSlug;
  const chapter=c.chapters[c.next];
  if(!hasOperation(game) || !chapter)return;
  const story=operations[game], order=orders[game];
  const me=c.players.find(p=>p.id===viewer);
  const partner=me && c.players.find(p=>p.id!==viewer && p.team===me.team);
  const opponent=me && c.players.find(p=>p.team!==me.team);
  const contact=game==="dune-2000" && opponent ? opponent.name+" has filed a competing claim."
    : game==="no-more-room-in-hell" && partner ? "If you lose sight of "+partner.name+", call out before you move."
    : partner ? partner.name+" is on your radio net." : opponent ? "Keep an eye out for "+opponent.name+"." : "";
  const prior=c.chapters[c.next-1];
  const result=prior?.evidence?story.dispatch(prior.name,prior.evidence.winner):"";
  const text=story.chapters[c.next].briefing;
  return {title:chapter.name,chapter:c.next+1,art:game,sender:order.sender,recipient:me?.name??"All players",
    lead:[result,contact].filter(Boolean).join(" "),story:text.replace(". ",".\n\n"),voice:undefined,
    note:chapter.briefing!==text?chapter.briefing:undefined,rule:order.rule,
    orders:[{team:me?.team??"All players",role:chapter.name,goal:order.goal,steps:order.steps[c.next],tip:order.tip}]};
}

export function operationEnding(c:Campaign,viewer?:string|null){
  if(!hasOperation(c.gameSlug) || c.next!==3 || !c.chapters.every(ch=>ch.evidence))return;
  const me=c.players.find(p=>p.id===viewer);
  const teams=[...new Set(c.players.map(p=>p.team))];
  const wins=teams.map(team=>({team,count:c.chapters.filter(ch=>ch.evidence?.winner===team).length})).sort((a,b)=>b.count-a.count);
  const lead=me?me.name+", ":"";
  if(c.gameSlug==="no-more-room-in-hell")return lead+"dispatch logged "+wins[0].count+" of three pickups. "+
    (wins[0].count?"The voice on the radio belongs to the first survivor you pulled out.":"Channel 9 has gone quiet.");
  if(wins[0].count===wins[1].count)return lead+"the last report came in level. Neither side has the deciding win.";
  return lead+wins[0].team+(c.gameSlug==="dune-2000"?" owns the field. The surveyors are already arguing over the next one.":" brought the convoy through. The drivers want their winnings.");
}
