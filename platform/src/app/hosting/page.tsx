import type { Metadata } from "next";
import { HostingStore } from "@/components/hosting/HostingStore";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Dedicated Game Server Hosting | Arena, Forge and Orbit",
  description: "Rent an always-on dedicated game server from PlayBound, or host on your own PC, VPS or cloud account. Pick your games and see the plan and price that fit.",
  path: "/hosting",
});

export default function HostingPage() {
  return <HostingStore />;
}
