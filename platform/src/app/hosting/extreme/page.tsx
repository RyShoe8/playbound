import { HostingTierDetails } from "@/components/hosting/HostingTierDetails";
import { PLAN_COPY } from "@/lib/dedicatedHosting/hostingCopy";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({ title: PLAN_COPY.extreme.title, description: PLAN_COPY.extreme.description, path: "/hosting/extreme" });

export default function HostingExtremePage() {
  return <HostingTierDetails tierKey="extreme" />;
}
