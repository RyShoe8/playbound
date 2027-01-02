import { duelSlugs } from "./campaignDuels";
import { campaignTable } from "./campaignStore";

// Only an accepted result on the same reader, build and template counts.
export async function campaignReportDates(){
  const table=await campaignTable();
  const reports=await table.aggregate<{_id:string;date:string}>([
    {$match:{$or:[{"runner.party":{$type:"string",$ne:""}},{"series.verifiedAttempts.0":{$exists:true}}],"campaign.next":{$gt:0},"campaign.source":{$ne:"local-demo"}}},
    {$project:{results:"$campaign.chapters.evidence",template:"$campaign.template",party:"$runner.party",accepted:"$series.verifiedAttempts"}},
    {$unwind:"$results"},
    {$match:{$or:[
      {party:{$type:"string",$ne:""},"results.gameSlug":{$in:["openra","wolfenstein-enemy-territory","factorio","mindustry","hurry-curry","freedoom","battle-for-wesnoth",...duelSlugs]}},
      {party:{$type:"string",$ne:""},"results.gameSlug":"valorant","results.source":"series-valorant-v1","results.observedBuild":{$type:"string",$ne:""}},
      {"results.gameSlug":"league-of-legends",$expr:{$in:["$results.attempt",{$ifNull:["$accepted",[]]}]}}
    ]}},
    {$group:{_id:{$concat:["$results.gameSlug","|","$results.editionSlug","|",{$cond:[{$eq:["$results.gameSlug","valorant"]},"$results.observedBuild","$results.build"]},"|","$results.source","|","$template.key","|",{$toString:"$template.version"}]},
      date:{$max:"$results.finishedAt"}}},
  ],{maxTimeMS:1500}).toArray();
  return Object.fromEntries(reports.filter(row=>row._id&&row.date).map(row=>[row._id,row.date]));
}
