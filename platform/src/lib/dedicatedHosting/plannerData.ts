import {
  billingLive,
  forgeEnrollment,
  orbitEnrollment,
} from "../selfHosted/availability";
import { softwareCheckoutEnabled } from "../selfHosted/billing";
import { machineGames as hostGames } from "./hostGames";
import { publicSizing } from "./sizingReview";
import { normalizeStatus } from "@/lib/catalogStatus";
import { cacheLife, cacheTag } from "next/cache";
import dbConnect from "@/lib/db";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { HOSTING_TIER_TAG, loadPublicTier } from "./publicTier";
import { HOSTING_TIER_KEYS } from "./tier";
import { offeredGames } from "./servers";
import { hostingChoices } from "./publicLineup";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import {
  dedicatedIntegration,
  HOSTABLE_SLUGS,
  DEDICATED_ONLY_GAMES,
  HOSTABLE_SLUG_ALIASES,
} from "@/lib/gameHost/catalog";

export type Workload = {
  key: string;
  uncapped?: boolean;
  recipe?: string;
  cover?: string;
  aliases?: string[];
  slug: string;
  title: string;
  edition: string;
  name: string;
  sizing?: ReturnType<typeof publicSizing>;
  sample?: {
    cores: number;
    ram: number;
    players: number;
    count: number;
    stale: boolean;
    date: string;
  };
};
export type ArenaPlan = {
  tier: string;
  region: string;
  label: string;
  packages: { slots: number; price: number }[];
  sizes: Record<string, number[]>;
};
export type PlannerData = {
  games: Workload[];
  plans: ArenaPlan[];
  online: boolean;
  software?: { forge: boolean; orbit: boolean };
};

// Use the same offers as Create server. A measured community profile can
// inform sizing without granting permission to rent that game.
export async function plannerData(): Promise<PlannerData> {
  "use cache";
  cacheLife("minutes");
  cacheTag(HOSTING_TIER_TAG, "hosting-inventory", "games", "editions");
  try {
    await dbConnect();
    const tiers = await Promise.all(
      HOSTING_TIER_KEYS.map((key) => loadPublicTier(key)),
    );
    const regions = await Promise.all(
      tiers.flatMap(({ tier, live }) => {
        const packages = tier.packages.filter(
          (p) =>
            p.enabled !== false &&
            p.slots > 0 &&
            p.stripePriceId &&
            p.currency?.toLowerCase() === "usd",
        );
        if (!live) return [];
        return tier.regions
          .filter((r) => r.salesEnabled)
          .map(async (region) => ({
            tier: tier.key,
            region,
            packages: tier.salesEnabled && !tier.startsDisabled ? packages : [],
            offers: await offeredGames(
              tier,
              region.key,
              Math.max(tier.maxSlotsSold, ...packages.map((p) => p.slots)),
            ),
          }));
      }),
    );
    const profiles = await CommunityServerProfile.find({})
      .select(
        "key gameSlug editionSlug recipeSlug verification envelope sampleCount lastSampleAt sizingReviews serverVersion baselineVersion",
      )
      .lean();
    const slugs = [
      ...new Set([
        ...HOSTABLE_SLUGS,
        ...Object.keys(hostGames).map((key) => key.split(":")[0]),
        ...Object.keys(DEDICATED_ONLY_GAMES),
        ...tiers.flatMap(({ tier }) =>
          tier.games.map((g) => g.profileKey.split(":")[0]),
        ),
        ...profiles.map((p) => p.gameSlug),
        ...regions.flatMap((r) => r.offers.map((o) => o.gameSlug)),
      ]),
    ];
    const catalog = await CatalogGame.find({
      $or: [{ slug: { $in: slugs } }, { features: "Dedicated Servers" }],
    })
      .select("slug title status published coverImage")
      .lean();
    const titles = catalog.filter((g) => normalizeStatus(g) === "published");
    const editions = await Edition.find({
      gameSlug: { $in: titles.map((g) => g.slug) },
      status: "active",
      visibility: "public",
      suppressesSeed: { $ne: true },
    })
      .select("gameSlug slug name features")
      .lean();
    const games = new Map<string, Workload>();
    const add = (key: string, slug: string, edition: string) => {
      if (games.has(key)) return true;
      const title = titles.find((g) => g.slug === slug)?.title;
      const ed = editions.find(
        (e) => e.gameSlug === slug && e.slug === edition,
      );
      const profile = profiles.find((p) => p.key === key);
      if (
        !edition &&
        [
          "alien-swarm",
          "rollercoaster-tycoon",
          "rimworld",
          "deus-ex-goty-edition",
          "battlefield-1943",
          "quake-ii-enhanced",
          "re-volt-rvgl",
        ].includes(slug)
      )
        return false;
      if (
        !title ||
        isNonDedicatedCatalogGame(slug, title) ||
        (edition && !ed) ||
        profile?.verification === "blocked" ||
        HOSTABLE_SLUG_ALIASES[slug]
      )
        return false;
      const m = profile?.envelope;
      const sample =
        profile?.sampleCount &&
        profile.lastSampleAt &&
        m &&
        m.cpuCores > 0 &&
        m.ramBytes > 0
          ? {
              cores: m.cpuCores,
              ram: m.ramBytes / 2 ** 30,
              players: m.measuredThroughPlayers,
              count: profile.sampleCount,
              stale:
                Date.now() - new Date(profile.lastSampleAt).getTime() >
                90 * 86400000,
              date: new Date(profile.lastSampleAt).toISOString().slice(0, 10),
            }
          : undefined;
      const name = edition
        ? ed?.name ||
          hostingChoices({
            gameSlug: slug,
            title,
            editions: [edition],
            hasBase: false,
          })[0]
        : "Base game";
      const cover = titles.find((g) => g.slug === slug)?.coverImage;
      const aliases = Object.entries(HOSTABLE_SLUG_ALIASES)
        .filter(([, canonical]) => canonical === slug)
        .map(([alias]) => alias);
      games.set(key, {
        key,
        slug,
        title,
        edition,
        name,
        sample,
        ...(profile?.recipeSlug ? { recipe: profile.recipeSlug } : {}),
        ...(profile?.sizingReviews?.length
          ? { sizing: publicSizing(profile) }
          : {}),
        aliases,
        ...(typeof cover === "string" && /^(https:\/\/|\/(?!\/))/.test(cover)
          ? { cover }
          : {}),
      });
      return true;
    };
    const plans: ArenaPlan[] = [];
    for (const { tier, region, packages, offers } of regions) {
      const sizes: Record<string, number[]> = {};
      for (const o of offers)
        if (add(o.profileKey, o.gameSlug, o.editionSlug || "")) {
          sizes[o.profileKey] = o.sizes;
          games.get(o.profileKey)!.uncapped = !o.capEnforced;
        }
      if (packages.length)
        plans.push({
          tier,
          region: region.key,
          label: region.label,
          packages: packages.map((p) => ({
            slots: p.slots,
            price: p.priceCents,
          })),
          sizes,
        });
    }
    for (const p of profiles)
      if (p.verification === "verified")
        add(
          p.key,
          p.gameSlug,
          p.editionSlug ||
            (p.key.split(":")[1] === "base" ? "" : p.key.split(":")[1] || ""),
        );
    // A dedicated integration can have a public guide without an active sale.
    for (const { slug } of titles) {
      if (Object.hasOwn(hostGames, slug) || dedicatedIntegration(slug))
        add(slug + ":base", slug, "");
    }
    for (const ed of editions)
      if (
        (Object.hasOwn(hostGames, ed.gameSlug + ":" + ed.slug) ||
          (ed.features?.includes("Dedicated Servers") &&
            dedicatedIntegration(ed.gameSlug, ed.slug))) &&
        !["base", "official"].includes(ed.slug)
      )
        add(ed.gameSlug + ":" + ed.slug, ed.gameSlug, ed.slug);
    return {
      games: [...games.values()].sort(
        (a, b) =>
          a.title.localeCompare(b.title) || a.edition.localeCompare(b.edition),
      ),
      plans,
      online: true,
      ...(billingLive() && await softwareCheckoutEnabled()
        ? { software: { forge: forgeEnrollment(), orbit: orbitEnrollment() } }
        : {}),
    };
  } catch (error) {
    if (process.env.MONGODB_URI)
      console.warn(
        "[hosting] planner unavailable",
        error instanceof Error ? error.name : "unknown",
      );
    return { games: [], plans: [], online: false };
  }
}
