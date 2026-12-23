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
import { HostingStore } from "@/components/hosting/HostingStore";
import { ServersWithoutPlan } from "@/components/hosting/HostingDashboard";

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
    return <HostingStore servers machines={machines}>{owner && <ServersWithoutPlan/>}</HostingStore>;
  }
  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">My Servers</h1>
        <p className="text-lg text-muted-foreground">Your saved worlds, players, maps, and server controls.</p>
      </header>
      {machines}
      <HostingDashboard planner={await plannerData()} />
    </div>
  );
}
