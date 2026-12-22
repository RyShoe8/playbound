import { campaignTable } from "./campaignStore";

// Only an accepted result on the same reader, build and template counts.
export async function campaignReportDates(){
  const table=await campaignTable();
  const reports=await table.aggregate<{_id:string;date:string}>([
    {$match:{"runner.party":{$exists:true},"campaign.next":{$gt:0},"campaign.source":{$ne:"local-demo"}}},
    {$project:{results:"$campaign.chapters.evidence",template:"$campaign.template"}},
    {$unwind:"$results"},
    {$group:{_id:{$concat:["$results.gameSlug","|","$results.editionSlug","|","$results.build","|","$results.source","|","$template.key","|",{$toString:"$template.version"}]},
      date:{$max:"$results.finishedAt"}}},
  ],{maxTimeMS:1500}).toArray();
  return Object.fromEntries(reports.filter(row=>row._id&&row.date).map(row=>[row._id,row.date]));
}
