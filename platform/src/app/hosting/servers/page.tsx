import type { Metadata } from "next";
import { SoftwareBilling } from "@/components/hosting/SoftwareBilling";
import { machineAccess } from "@/lib/selfHosted/billing";
import {OrbitRecovery} from "@/components/hosting/OrbitRecovery";
import { ConnectedMachines } from "@/components/hosting/ConnectedMachines";
import { HostingDashboard } from "@/components/hosting/HostingDashboard";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { currentSubscription } from "@/lib/dedicatedHosting/servers";
import { RUNNABLE_STATUSES } from "@/lib/dedicatedHosting/entitlement";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { licenses } from "@/lib/dedicatedHosting/planner";
import HostingPage from "../page";

export const metadata: Metadata = {
  title: "My Servers — PlayBound Hosting",
  robots: { index: false },
};

export default async function HostingServersPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerSession(authOptions);
  const owner = session?.user?.id;
  const { product, machines: requested, period } = await searchParams;
  const license = product === "forge" || product === "orbit";
  const count = license && typeof requested === "string"
    ? licenses.find((l) => String(l.machines) === requested)?.machines ?? 1 : 1;
  const cycle = license && period === "month" ? "month" : "year";
  if (license && !owner) {
    const params = new URLSearchParams({ product, machines: String(count), period: cycle });
    redirect("/login?callbackUrl=" + encodeURIComponent("/hosting/servers?" + params + "#software-license"));
  }
  const [subscription, access] = await Promise.all([
    owner ? currentSubscription(owner) : null,
    owner ? machineAccess(owner) : null,
  ]);
  const machines = owner && (access?.machinePilot || access?.softwareBilling) ? (
    <>
      {access.softwareBilling && <SoftwareBilling product={license ? product : undefined} machines={count} period={cycle}/>}
      {access.machinePilot && <><ConnectedMachines/><OrbitRecovery owner={owner}/></>}
    </>
  ) : null;
  if (!subscription || !(RUNNABLE_STATUSES as readonly string[]).includes(subscription.status)) {
    return <>{machines}<HostingPage/></>;
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      {machines}
      <HostingDashboard planner={await plannerData()} />
    </div>
  );
}
