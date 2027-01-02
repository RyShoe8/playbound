import { notFound } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import { isTrial } from "../../../../../public/library-owned/campaignTrials.mjs";
import { missions } from "@/lib/events/campaignCards";
import { previewCampaign } from "@/lib/events/campaignPreview";
import { CampaignPreview } from "@/components/events/CampaignPreview";

// Everyone plays on the same side in these.
const coop = new Set(["battle-for-wesnoth", "freedoom", "mindustry", "hurry-curry", "factorio", "no-more-room-in-hell"]);

export function generateStaticParams() {
  return missions.filter(card=>!isTrial(card)).map(({key}) => ({key}));
}
export async function generateMetadata({params}: {params:Promise<{key:string}>}) {
  const {key} = await params;
  const card = missions.find(m => m.key === key);
  if (!card || isTrial(card)) return { title: "Campaign", robots: {index:false, follow:false} };
  return pageMetadata({
    title: `${card.title} · ${card.game} ${coop.has(card.slug) ? "co-op campaign" : "campaign"}`,
    description: card.story,
    path: `/events/campaigns/${key}`,
  });
}
export default async function Preview({params}: {params:Promise<{key:string}>}) {
  const {key}=await params;
  const card=missions.find(m=>m.key===key);
  if(!card || (isTrial(card) && !await viewerCanSeeTesting()))notFound();
  const data = previewCampaign(key);
  if (!data) notFound();
  return <CampaignPreview data={data} />;
}
