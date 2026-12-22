import { loadServerInventory } from "@/lib/gameHost/catalogSnapshot";
import { adminCapabilities } from "@/lib/gameHost/adminCapabilities";
import { ServerCapabilities } from "@/components/admin/ServerCapabilities";
import {campaignTable} from "@/lib/events/campaignStore";
import {inPreview} from "@/lib/preview";
import { Suspense } from "react";
import { connection } from "next/server";
import { NetworkPanel } from "@/components/admin/NetworkPanel";
import type { Metadata } from "next";
import { CommunityHostingPanel } from "@/components/admin/CommunityHostingPanel";

export const metadata: Metadata = {
  title: "Game Servers — Connect Admin",
  description: "PlayBound Connect dedicated hosting and VPS monitoring",
};

// Only an accepted result on the same reader, build and template counts.
async function reportDates(){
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
async function Capabilities(){
  // Live host capacity and the latest accepted results belong to this request.
  await connection();
  const inventory=await loadServerInventory().catch(()=>null);
  if(!inventory)return <p>Server data and controls are temporarily unavailable.</p>;
  const rows=inventory.rows.map(adminCapabilities).sort((a,b)=>a.title.localeCompare(b.title)||a.name.localeCompare(b.name));
  const reports=await reportDates().catch(()=>null);
  return <ServerCapabilities rows={rows} stale={inventory.stale||inventory.degraded}
    reports={reports} hostEnabled={inventory.campaignRooms}
    siteEnabled={inPreview("party")&&process.env.PLAYBOUND_CAMPAIGN_ROOMS==="1"}/>;
}
export default function ConnectGameServersPage() {
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Game Servers</h1>
      <Suspense fallback={<p>Checking server capabilities…</p>}><Capabilities/></Suspense>
      <NetworkPanel />
      <CommunityHostingPanel />
    </div>
  );
}
