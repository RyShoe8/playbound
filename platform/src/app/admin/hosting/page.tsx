import {managementEnabled} from "@/lib/selfHosted/availability";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { canWriteAdmin } from "@/lib/adminAccess";
import type { Metadata } from "next";
import { AdminHostingPanel } from "@/components/admin/AdminHostingPanel";

export const metadata: Metadata = {
  title: "Hosting — Admin",
  description: "Manage Arena hosting and Forge and Orbit software licenses.",
};

export default async function AdminHostingPage() {
  const session = await getServerSession(authOptions);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Hosting</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Arena runs on PlayBound servers. Forge covers customer machines and Orbit covers Lightsail instances.
        </p>
      </div>
      <AdminHostingPanel
        canManage={canWriteAdmin(session?.user?.role)}
        privateTesting={managementEnabled()}
      />
    </div>
  );
}
