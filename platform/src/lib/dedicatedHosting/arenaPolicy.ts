import type { HostingTier, HostingTierKey, TierGame } from "./tier";

export const plans = ["basic", "pro", "extreme"] as const;
export type Availability = "available" | "existing" | "disabled";
export type Selection = {
  key: string;
  minimum: HostingTierKey | null;
  availability: Availability;
};
export type Rule = Selection & {
  limits: Partial<
    Record<
      HostingTierKey,
      Pick<TierGame, "supportedRegions" | "allowedMods" | "adminNote">
    >
  >;
};
export type Grant = {
  server: string;
  subscription: string;
  key: string;
  tier: string;
};
export type Policy = { revision: string; rules: Rule[]; grants: Grant[] };
export function includesPlan(row: Selection, tier: HostingTierKey) {
  return (
    row.minimum !== null && plans.indexOf(row.minimum) <= plans.indexOf(tier)
  );
}
export function availableForNewServer(row: Selection, tier: HostingTierKey, eligible: boolean) {
  return eligible && row.availability === "available" && includesPlan(row, tier);
}

export function inferRules(tiers: HostingTier[]) {
  const rows = new Map<string, Rule>();
  const conflicts: string[] = [];
  for (const tier of plans) {
    for (const g of tiers.find((t) => t.key === tier)?.games ?? []) {
      const key = g.profileKey;
      const rule: Rule = rows.get(key) ?? {
        key,
        minimum: null,
        availability: "disabled",
        limits: {},
      };
      rule.limits[tier] = {
        supportedRegions: g.supportedRegions,
        allowedMods: g.allowedMods,
        adminNote: g.adminNote,
      };
      if (
        g.enabled &&
        g.newServerCreationEnabled &&
        rule.availability !== "available"
      ) {
        rule.minimum = tier;
        rule.availability = "available";
      } else if (g.enabled && g.existingServerStartEnabled && !rule.minimum) {
        rule.minimum = tier;
        rule.availability = "existing";
      }
      if (
        g.enabled &&
        g.newServerCreationEnabled &&
        !g.existingServerStartEnabled
      )
        conflicts.push(key + " creates without restart on " + tier);
      rows.set(key, rule);
    }
  }
  for (const rule of rows.values())
    for (const tier of tiers) {
      const g = tier.games.find((g) => g.profileKey === rule.key);
      if (
        (includesPlan(rule, tier.key as HostingTierKey) &&
          rule.availability === "available") !==
        Boolean(g?.enabled && g.newServerCreationEnabled)
      )
        conflicts.push(rule.key + " changes creation on " + tier.key);
    }
  return { rules: [...rows.values()], conflicts };
}
export function canStart(policy: Policy, grant: Grant) {
  const rule = policy.rules.find((r) => r.key === grant.key);
  if (!rule || rule.availability === "disabled" || !rule.minimum) return false;
  return (
    (rule.availability === "available" &&
      plans.some((p) => p === grant.tier && includesPlan(rule, p))) ||
    policy.grants.some(
      (g) =>
        g.server === grant.server &&
        g.subscription === grant.subscription &&
        g.key === grant.key &&
        g.tier === grant.tier,
    )
  );
}
export function projectGames(
  policy: Policy,
  tier: HostingTier,
  ready: ReadonlySet<string>,
): TierGame[] {
  const plan = tier.key as HostingTierKey;
  return policy.rules.map((r) => {
    const enabled = includesPlan(r, plan) && r.availability !== "disabled";
    const limits = r.limits[plan] ?? {
      supportedRegions: tier.regions.map((v) => v.key),
      allowedMods: [],
    };
    return {
      ...limits,
      profileKey: r.key,
      enabled,
      existingServerStartEnabled: enabled,
      newServerCreationEnabled:
        availableForNewServer(r, plan, ready.has(r.key)),
    };
  });
}
