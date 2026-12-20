import {managementEnabled} from "@/lib/selfHosted/availability";
import type { Metadata } from "next";
import { SoftwareBilling } from "@/components/hosting/SoftwareBilling";
import { softwareBillingEnabled } from "@/lib/selfHosted/billing";
import {OrbitRecovery} from "@/components/hosting/OrbitRecovery";
import { ConnectedMachines } from "@/components/hosting/ConnectedMachines";
import { HostingDashboard } from "@/components/hosting/HostingDashboard";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { currentSubscription } from "@/lib/dedicatedHosting/servers";
import { RUNNABLE_STATUSES } from "@/lib/dedicatedHosting/entitlement";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import HostingPage from "../page";

export const metadata: Metadata = {
  title: "My Servers — PlayBound Hosting",
  robots: { index: false },
};

export default async function HostingServersPage() {
  const session = await getServerSession(authOptions);
  const subscription = session?.user?.id ? await currentSubscription(session.user.id) : null;
  const pilot=session?.user?.id && managementEnabled();
  const machines=pilot?<>{softwareBillingEnabled() && <SoftwareBilling/>}<ConnectedMachines/><OrbitRecovery owner={session!.user.id}/></>:null;
  if (!subscription || !(RUNNABLE_STATUSES as readonly string[]).includes(subscription.status)) {
    return pilot?<>{machines}<HostingPage/></>:<HostingPage />;
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      {machines}
      <HostingDashboard planner={await plannerData()} />
    </div>
  );
}
