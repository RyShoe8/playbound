import { HostingTierDetails } from "@/components/hosting/HostingTierDetails";
import { PLAN_COPY } from "@/lib/dedicatedHosting/hostingCopy";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({ title: PLAN_COPY.basic.title, description: PLAN_COPY.basic.description, path: "/hosting/basic" });

export default function HostingBasicPage() {
  return <HostingTierDetails tierKey="basic" />;
}
