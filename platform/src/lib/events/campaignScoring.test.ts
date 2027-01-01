import { expect, it } from "vitest";
import { previewCards, isTrial } from "../../../public/library-owned/campaignSamples.mjs";
import { automaticCard, managedCard, scoringPath } from "./campaignScoring";
import { campaignReview, reviewEntry } from "./campaignReview";
import { campaignCheck, hostedCampaign } from "./campaignVerification";
import { routeFor } from "./campaignRoutes";
import { seriesTemplates } from "./campaignFormats";

const checks={
  automatic:["valorant"],
  lookup:["hawken-hawkening","league-of-legends","dota-2"],
  file:["battlefield-1943","f-e-a-r-platinum","unreal-tournament","goldeneye-source","sonic-robo-blast-2-kart","no-more-room-in-hell","librecorsa","zero-k","beyond-all-reason","freeciv","star-wars-jedi-knight-ii","quake-iii-arena","teeworlds"],
  none:["battlefield-1942-anthology","re-volt-rvgl","guild-wars-2","old-school-runescape",
    "path-of-exile","eve-online","ryzom","albion-online","hearthstone","star-trek-online","star-wars-the-old-republic","apex-legends"],
};
const cases=Object.entries(checks).flatMap(([kind,slugs])=>slugs.map(slug=>({kind,slug})));

it.each(cases)("checks $slug for $kind scoring without awarding a live result",({slug,kind})=>{
  const setup={status:"todo",source:"Campaign setup",detail:"Online · Review"} as const;
  const review=campaignReview(slug,reviewEntry(slug,setup));
  expect(review?.scoring).toBe(kind);
  expect(review?.level).not.toBe("Verified");
  expect(review?.finding).toBeTruthy();
  const template=seriesTemplates.find(t=>t.gameSlug===slug);
  const key=[slug,template?.editions[0]??"official","build","series-"+slug+"-v1","series-"+slug,1].join("|");
  const result=campaignCheck(slug,[],false,{[key]:"2026-12-01"},()=>"build",[],
    {name:"Match API",issue:slug==="valorant"?"Missing sign-on":null});
  expect(result?.status).not.toBe("live");
  if(kind!=="automatic")expect(previewCards.some(c=>c.slug===slug && !isTrial(c))).toBe(false);
});

// Adding copy, a generic export or a test scorecard cannot register a new game.
it.each(previewCards)("requires a scoring path for $key",card=>{
  expect(managedCard(card)).toBe(true);
  if(isTrial(card)){
    expect(scoringPath(card.slug).kind).toBe("file");
    expect(automaticCard(card)).toBe(false);
    return;
  }
  expect(automaticCard(card)).toBe(true);
  expect(scoringPath(card.slug).kind).toBe("automatic");
  if(card.slug!=="valorant")expect(routeFor(card.key)??hostedCampaign(card.slug)).toBeTruthy();
});

it("rejects unregistered titles, alternate keys and unsupported trial editions",()=>{
  for(const slug of ["terraria","red-eclipse","team-fortress-2","counter-strike-source","league-of-legends","missing"]){
    expect(managedCard({...previewCards[0],slug,key:"series-"+slug})).toBe(false);
  }
  expect(automaticCard({key:"series-other",slug:"valorant"})).toBe(false);
  expect(managedCard({...previewCards.find(c=>c.slug==="minecraft")!,edition:"bedrock"})).toBe(false);
});

it("checks the actual VALORANT build before showing an accepted match",()=>{
  const reports={"valorant|official|10.05|series-valorant-v1|series-valorant|1":"2026-12-25"};
  const check=(version:string)=>campaignCheck("valorant",[],false,reports,()=>version,[],{name:"Riot",issue:null});
  expect(check("10.05")?.detail).toContain("accepted match");
  expect(check("10.06")?.detail).not.toContain("accepted match");
});

// These reviewed online releases have no production scorer. A file reader
// and an assessment marked N/A must both stay off the campaign shelf.
it.each([
  "arcane-merchant", "ballisticng", "blastlane-racers", "city-of-heroes-homecoming",
  "cityrt", "easy-red-2", "enlisted", "fishing-planet",
  "ironwolf", "malignus", "marvel-rivals", "mesozoic-dawn",
  "next-gen-chess", "omega-strikers", "once-human", "pixreveal",
  "poolsim", "property-rush", "quake-champions", "sephiria",
  "slapshot-rebound", "sport-animals", "star-conflict", "lord-of-the-rings-online",
  "tinywind", "rainbow-six-siege", "tyr", "where-winds-meet",
  "war-thunder", "pokemon-redstone", "zeldamon", "vidrip-party",
])("keeps %s out of automatic play until a trusted result is available",slug=>{
  expect(scoringPath(slug).kind).toBe(slug==="rainbow-six-siege"?"file":"none");
  expect(previewCards.some(c=>c.slug===slug)).toBe(false);
  expect(managedCard({ ...previewCards[0],slug,key:"series-"+slug })).toBe(false);
  expect(campaignCheck(slug,[],false,{},()=>"build")?.status).not.toBe("live");
});
