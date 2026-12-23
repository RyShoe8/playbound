import { notFound } from "next/navigation";
import { missions } from "@/lib/events/campaignCards";
import { previewCampaign } from "@/lib/events/campaignPreview";
import { CampaignPreview } from "@/components/events/CampaignPreview";

export function generateStaticParams() {
  return missions.map(({key}) => ({key}));
}
export async function generateMetadata({params}: {params:Promise<{key:string}>}) {
  const {key} = await params;
  const card = missions.find(m => m.key === key);
  return { title: card ? card.title + " · " + card.game + " campaign preview" : "Campaign preview" };
}
export default async function Preview({params}: {params:Promise<{key:string}>}) {
  const data = previewCampaign((await params).key);
  if (!data) notFound();
  return <CampaignPreview data={data} />;
}
