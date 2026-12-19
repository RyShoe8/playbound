import { NetworkPanel } from "@/components/admin/NetworkPanel";
import type { Metadata } from "next";
import { CommunityHostingPanel } from "@/components/admin/CommunityHostingPanel";

export const metadata: Metadata = {
  title: "Game Servers — Connect Admin",
  description: "PlayBound Connect dedicated hosting and VPS monitoring",
};

export default function ConnectGameServersPage() {
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Game Servers</h1>
      <NetworkPanel />
      <CommunityHostingPanel />
    </div>
  );
}
