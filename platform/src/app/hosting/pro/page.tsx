import { HostingTierDetails } from "@/components/hosting/HostingTierDetails";
import { PLAN_COPY } from "@/lib/dedicatedHosting/hostingCopy";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({ title: PLAN_COPY.pro.title, description: PLAN_COPY.pro.description, path: "/hosting/pro" });

export default function HostingProPage() {
  return <HostingTierDetails tierKey="pro" />;
}
