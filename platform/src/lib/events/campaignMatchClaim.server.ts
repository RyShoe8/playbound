import type { mongo } from "mongoose";
import type { CampaignDocument } from "./campaignRepository";
import type { Evidence } from "./campaign";

// Claim the provider ID in the same atomic update as the result. A failed
// write cannot consume a match and two concurrent campaigns cannot share it.
export async function matchClaim(table:mongo.Collection<CampaignDocument>,eventId:string,e:Evidence){
  const key=e.gameSlug+"|"+e.matchId.toLowerCase();
  await table.createIndex({providerMatchKeys:1},{unique:true,sparse:true});
  // Older results have no claim key. Only check their verified chapter,
  // since a different chapter in the same series may have been an offline test.
  const legacy=await table.aggregate([
    {$match:{_id:{$ne:eventId},"campaign.gameSlug":e.gameSlug,"campaign.chapters.evidence.matchId":e.matchId}},
    {$unwind:"$campaign.chapters"},
    {$match:{"campaign.chapters.evidence.matchId":e.matchId,$or:[
      {"runner.valorant":{$exists:true}},
      {$expr:{$in:["$campaign.chapters.evidence.attempt",{$ifNull:["$series.verifiedAttempts",[]]}]}}
    ]}},
    {$limit:1},{$project:{_id:1}}
  ]).hasNext();
  if(legacy)throw Error("Match already scored");
  return key;
}
