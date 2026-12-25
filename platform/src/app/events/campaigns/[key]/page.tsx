import { notFound } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { missions } from "@/lib/events/campaignCards";
import { previewCampaign } from "@/lib/events/campaignPreview";
import { CampaignPreview } from "@/components/events/CampaignPreview";

// Everyone plays on the same side in these.
const coop = new Set(["battle-for-wesnoth", "freedoom", "mindustry", "factorio", "no-more-room-in-hell"]);

export function generateStaticParams() {
  return missions.map(({key}) => ({key}));
}
export async function generateMetadata({params}: {params:Promise<{key:string}>}) {
  const {key} = await params;
  const card = missions.find(m => m.key === key);
  if (!card) return { title: "Campaign" };
  return pageMetadata({
    title: `${card.title} · ${card.game} ${coop.has(card.slug) ? "co-op campaign" : "campaign"}`,
    description: card.story,
    path: `/events/campaigns/${key}`,
  });
}
export default async function Preview({params}: {params:Promise<{key:string}>}) {
  const data = previewCampaign((await params).key);
  if (!data) notFound();
  return <CampaignPreview data={data} />;
}
