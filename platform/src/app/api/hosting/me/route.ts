import {billingTest} from "@/lib/selfHosted/availability";
import { machineAccess } from "@/lib/selfHosted/billing";
import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { getTier } from "@/lib/dedicatedHosting/tier";
import { currentSubscription, listCustomerServers, offeredGames } from "@/lib/dedicatedHosting/servers";
import { customerServerView } from "@/lib/dedicatedHosting/view";
import { sharedServers } from "@/lib/dedicatedHosting/servers";
import DedicatedCapacityHold from "@/lib/models/DedicatedCapacityHold";
import { listManagedHostRooms, type InstallProgress } from "@/lib/gameHost/client";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { getPlatformLimits, LIVE_STATUSES } from "@/lib/entitlements/pool";

/** GET /api/hosting/me — the signed-in customer's PlayBound Dedicated plan and saved servers. */
export async function GET(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [sub, shared] = await Promise.all([currentSubscription(userId), sharedServers(userId)]);
  const { machinePilot, softwareBilling } = await machineAccess(userId);
  const softwareSandbox=softwareBilling && billingTest();
  const sharedView = shared.map((s) => ({ ...customerServerView(s as Record<string, unknown>), role: s.role }));
  if (!sub) return NextResponse.json({ machinePilot, softwareBilling, softwareSandbox, subscription: null, servers: [], shared: sharedView }, { headers: { "cache-control": "no-store" } });
  const tier = await getTier(sub.tier);
  const [servers, games, pendingUpgrade] = await Promise.all([
    listCustomerServers(String(sub._id)), offeredGames(tier, sub.regionKey, sub.slotCapacity),
    DedicatedCapacityHold.findOne({ planChangeSubscriptionId: sub._id, state: "held" }).select({ toSlots: 1 }).lean(),
  ]);
  const region = tier.regions.find((r) => r.key === sub.regionKey);
  const { parties, boost } = await planPartyUsage(String(sub._id));
  const serverViews = servers.map((server) => ({ ...customerServerView(server), install: null as InstallProgress | null }));
  if (serverViews.some((server) => server.online && server.runtimeState === "pending")) {
    const agent = await listManagedHostRooms();
    if (agent.ok) {
      const rooms = new Map(agent.rooms.map((room) => [room.communityServerId, room]));
      for (const server of serverViews) {
        if (!server.online || server.runtimeState !== "pending") continue;
        const room = rooms.get(server.id);
        const job = agent.jobs[server.id];
        if (room) {
          server.runtimeState = "running";
          server.host = room.host;
          server.port = room.port;
          server.statusReason = null;
        } else if (job?.status === "pending") {
          server.install = job.install ?? null;
        } else if (job?.status === "failed") {
          server.runtimeState = "failed";
          server.statusReason = job.error || "The game server could not start.";
        }
      }
    }
  }
  return NextResponse.json(
    {
      machinePilot,softwareBilling,softwareSandbox,
      subscription: {
        id: String(sub._id),
        tierName: tier.name,
        regionKey: sub.regionKey,
        regionLabel: region?.label || sub.regionKey,
        slotCapacity: sub.slotCapacity,
        allocatedSlots: sub.allocatedSlots,
        runningServers: sub.runningServers ?? 0,
        status: sub.status,
        source: sub.source,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        currentPeriodEnd: sub.currentPeriodEnd,
        scheduledChange: sub.scheduledChange ? { targetSlots: sub.scheduledChange.targetSlots, effectiveAt: sub.scheduledChange.effectiveAt, state: sub.scheduledChange.state } : null,
      },
      limits: { maxSavedServers: tier.maxSavedServers, startsDisabled: tier.startsDisabled },
      packages: tier.packages.filter((p) => p.enabled && p.stripePriceId).map((p) => ({ slots: p.slots, priceCents: p.priceCents, currency: p.currency })),
      pendingUpgradeSlots: pendingUpgrade?.toSlots || null,
      games,
      servers: serverViews,
      shared: sharedView,
      parties,
      boost,
    },
    { headers: { "cache-control": "no-store" } }
  );
}

/**
 * Parties holding this plan’s slots and the party currently using Crew.
 * Shown beside the servers so the slot bar adds up.
 */
async function planPartyUsage(subscriptionId: string) {
  const [limits, live] = await Promise.all([
    getPlatformLimits(),
    Party.find({
      status: { $in: LIVE_STATUSES },
      $or: [{ subscriptionId, subscriptionSlots: { $gt: 0 } }, { "boost.subscriptionId": subscriptionId }],
    })
      .select({ name: 1, gameSlug: 1, subscriptionSlots: 1, subscriptionId: 1, boost: 1, members: 1, leaderId: 1 })
      .lean() as Promise<Array<Record<string, unknown>>>,
  ]);
  const userIds = new Set<string>();
  for (const p of live) {
    userIds.add(String(p.leaderId));
    const b = p.boost as { userId?: unknown } | null;
    if (b?.userId) userIds.add(String(b.userId));
  }
  const users = await User.find({ _id: { $in: [...userIds] } }).select({ username: 1 }).lean();
  const nameOf = new Map(users.map((u) => [String(u._id), String((u as { username?: string }).username || "Player")]));
  const parties = live
    .filter((p) => String(p.subscriptionId) === subscriptionId && Number(p.subscriptionSlots) > 0)
    .map((p) => ({
      id: String(p._id),
      name: typeof p.name === "string" && p.name ? p.name : `${nameOf.get(String(p.leaderId)) || "Player"}'s party`,
      gameSlug: (p.gameSlug as string) || null,
      slots: Number(p.subscriptionSlots) || 0,
      members: Array.isArray(p.members) ? p.members.length : 0,
    }));
  const boosting = live.find((p) => String((p.boost as { subscriptionId?: unknown } | null)?.subscriptionId) === subscriptionId);
  const boostUser = (boosting?.boost as { userId?: unknown } | undefined)?.userId;
  return {
    parties,
    boost: {
      enabled: limits.partyBoostEnabled,
      seats: limits.partyBoostSeats,
      inUse: boosting
        ? {
            partyId: String(boosting._id),
            holderUsername: boostUser ? nameOf.get(String(boostUser)) || "Player" : "Player",
          }
        : null,
    },
  };
}
