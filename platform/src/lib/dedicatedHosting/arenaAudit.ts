import { machineReadiness } from "../selfHosted/machineReadiness";
import { createHash } from "node:crypto";
import { catalogSnapshot } from "../gameHost/catalogSnapshot";
import PlatformEvent from "../models/PlatformEvent";
import CapacityReservation from "../models/CapacityReservation";
import CommunityServer from "../models/CommunityServer";
import DedicatedSubscription from "../models/DedicatedSubscription";
import DedicatedHostingTier from "../models/DedicatedHostingTier";
import {
  legacyTier,
  slotCapEnforced,
  allowedSlotSizes,
  tierGame,
} from "./tier";
import {
  canStart,
  inferRules,
  plans,
  projectGames,
  type Grant,
  type Rule,
} from "./arenaPolicy";
import { currentRevision, revisions } from "./arenaStore";
import { rentalProfileAllowed } from "./pendingGames";

export async function arenaAudit() {
  const snapshot = await catalogSnapshot();
  const [head, tiers, original, servers, subs, events, bookings] =
    await Promise.all([
      currentRevision(),
      Promise.all(plans.map(legacyTier)),
      DedicatedHostingTier.find({}).sort({ key: 1 }).lean(),
      CommunityServer.find({ ownerType: "user" })
        .select("profileKey dedicatedSubscriptionId runtimeState")
        .sort({ _id: 1 })
        .lean(),
      DedicatedSubscription.find({})
        .select("tier regionKey status")
        .sort({ _id: 1 })
        .lean(),
      PlatformEvent.find({
        status: { $nin: ["draft", "completed", "cancelled"] },
        $or: [
          { endsAt: { $gt: new Date() } },
          { startsAt: { $gte: new Date() } },
        ],
      })
        .select("hostingMode gameSlug editionSlug generatedBy")
        .lean(),
      CapacityReservation.find({
        state: { $in: ["active", "planned", "missed"] },
        protectedUntil: { $gte: new Date() },
      })
        .select("eventId profileKey state decisionReason")
        .lean(),
    ]);
  const eventIssues: string[] = [];
  for (const event of events) {
    const key = event.gameSlug + ":" + (event.editionSlug || "base");
    const reservation = bookings.find(
      (r) => String(r.eventId) === String(event._id),
    );
    if (!reservation && event.hostingMode !== "hosted") continue;
    const row = snapshot.describe(key);
    const reason = !reservation
      ? "Missing reservation"
      : reservation.profileKey !== key
        ? "Reservation is for " + reservation.profileKey
        : event.hostingMode === "event"
          ? "Unexpected reservation"
          : reservation.decisionReason ||
            (!row.eventHosting ? "Check event eligibility" : null);
    if (reason) eventIssues.push(key + " · " + reason);
  }
  const rotationIssues = snapshot.profiles
    .filter((p) => p.enabled && !snapshot.describe(p.key).eventHosting)
    .map((p) => p.key);
  const active = head && !head.legacy ? head : null;
  for (const tier of tiers)
    for (const row of snapshot.rows.filter((r) => r.slug === "openra")) {
      if (tier.games.some((g) => g.profileKey === row.key)) continue;
      const inherited = tierGame(tier, row.key);
      if (inherited) tier.games.push(inherited);
    }
  const inferred = inferRules(tiers);
  const rules: Rule[] = [...(active?.rules ?? inferred.rules)];
  const keys = new Set(rules.map((r) => r.key));
  for (const key of [
    ...snapshot.rows.map((r) => r.key),
    ...servers.map((s) => s.profileKey),
    ...snapshot.profiles.map((p) => p.key),
  ]) {
    if (!key || keys.has(key)) continue;
    keys.add(key);
    rules.push({ key, minimum: null, availability: "disabled", limits: {} });
  }
  const grants: Grant[] = [],
    conflicts = active ? [] : [...inferred.conflicts];
  for (const s of servers) {
    const subscription = String(s.dedicatedSubscriptionId);
    const sub = subs.find((v) => String(v._id) === subscription);
    const tier = tiers.find((t) => t.key === sub?.tier);
    if (!tier) {
      conflicts.push("Missing subscription for " + s.profileKey);
      continue;
    }
    const g = tierGame(tier, s.profileKey);
    if (
      !active &&
      g?.enabled &&
      g.existingServerStartEnabled &&
      (sub?.regionKey !== snapshot.region ||
        (g.supportedRegions.length &&
          !g.supportedRegions.includes(sub.regionKey)))
    )
      conflicts.push(
        s.profileKey + " has a saved server outside its supported region",
      );
    const grant = {
      server: String(s._id),
      subscription,
      key: s.profileKey,
      tier: tier.key,
    };
    if (
      active
        ? canStart(active, grant)
        : g?.enabled && g.existingServerStartEnabled
    ) {
      grants.push(grant);
      if (!active && !snapshot.describe(grant.key).ready)
        conflicts.push(
          grant.key + " has existing servers without a ready recipe",
        );
    } else if (
      !active &&
      canStart({ rules, grants: [], revision: "preview" }, grant)
    )
      conflicts.push(grant.key + " would gain start rights");
  }
  const rows = rules.map(({ key, minimum, availability, limits }) => {
    const row = snapshot.describe(key);
    const saved = servers.filter((s) => s.profileKey === key);
    return {
      ...row,
      minimum,
      availability,
      saved: saved.length,
      running: saved.filter((s) => s.runtimeState === "running").length,
      protectedCount: grants.filter((g) => g.key === key).length,
      cap: slotCapEnforced(row.recipe),
      coverage: plans.flatMap((plan) => {
        const tier = tiers.find((t) => t.key === plan)!;
        const regions = limits[plan]?.supportedRegions;
        if (regions?.length && !regions.includes(snapshot.region)) return [];
        if (!tier.salesEnabled) return [plan];
        if (
          !tier.regions.some((r) => r.salesEnabled && r.key === snapshot.region)
        )
          return [];
        const game = {
          profileKey: key,
          enabled: true,
          newServerCreationEnabled: true,
          existingServerStartEnabled: true,
          supportedRegions: [snapshot.region],
          allowedMods: [],
        };
        return tier.packages.some(
          (p) =>
            p.enabled !== false &&
            allowedSlotSizes(tier, game, p.slots, row.maxPlayers).length,
        )
          ? [plan]
          : [];
      }),
      regions: tiers.map(
        (t) =>
          t.key +
          " · " +
          (tierGame(t, key)?.supportedRegions?.join(", ") || snapshot.region),
      ),
    };
  });
  if (
    !active &&
    tiers.some(
      (t) =>
        t.salesEnabled &&
        t.games.some((g) => g.enabled && g.newServerCreationEnabled),
    ) &&
    !rows.some((r) => r.minimum && r.availability === "available" && r.eligible)
  ) {
    conflicts.push(
      "No paid game has a matching startup test. Check the game-host version and retest before activation.",
    );
  }
  const differences: string[] = [];
  if (!active)
    for (const tier of tiers) {
      const projected = projectGames(
        { rules, grants, revision: "preview" },
        tier,
        snapshot.ready,
      );
      for (const region of tier.regions)
        for (const pack of tier.packages.filter((p) => p.enabled !== false)) {
          const visible = (games: typeof tier.games) =>
            games
              .filter(
                (g) =>
                  g.enabled &&
                  g.newServerCreationEnabled &&
                  rentalProfileAllowed(g.profileKey) &&
                  (!g.supportedRegions.length ||
                    g.supportedRegions.includes(region.key)) &&
                  allowedSlotSizes(
                    tier,
                    g,
                    pack.slots,
                    snapshot.describe(g.profileKey).maxPlayers,
                  ).length,
              )
              .map((g) => g.profileKey);
          const old = visible(tier.games),
            next = region.key === snapshot.region ? visible(projected) : [];
          for (const key of new Set([...old, ...next]))
            if (old.includes(key) !== next.includes(key))
              differences.push(
                [
                  tier.key,
                  region.key,
                  pack.slots,
                  key,
                  next.includes(key) ? "added" : "withheld",
                ].join(" · "),
              );
        }
    }
  rules.sort((a, b) => a.key.localeCompare(b.key));
  const previous = head?.previous
    ? await revisions().findOne({ _id: head.previous })
    : null;
  const rollbackBlocks = grants
    .filter((grant) => {
      if (previous && !previous.legacy) return !canStart(previous, grant);
      const tier = tiers.find((t) => t.key === grant.tier);
      const old = tier && tierGame(tier, grant.key);
      return !old?.enabled || !old.existingServerStartEnabled;
    })
    .map((g) => g.key);
  const rollback =
    head && !head.legacy
      ? {
          target:
            previous && !previous.legacy ? previous.revision : "Legacy tiers",
          blocked: rollbackBlocks,
        }
      : null;
  const token = createHash("sha256")
    .update(
      JSON.stringify([
        head?.revision,
        original,
        servers,
        subs,
        rules,
        rows
          .map((r) => [r.key, r.reason, r.eligible, r.version, r.testedAt])
          .sort(),
        differences.slice().sort(),
      ]),
    )
    .digest("hex");
  return {
    head,
    previous,
    original,
    tiers,
    grants,
    rules,
    view: {
      machines: machineReadiness(snapshot.describe),
      rollback,
      eventIssues,
      rotationIssues,
      token,
      revision: head?.revision,
      active: !!active,
      rows,
      conflicts,
      differences,
      at: snapshot.at,
      stale: snapshot.stale || snapshot.degraded,
      region: snapshot.region,
    },
  };
}
