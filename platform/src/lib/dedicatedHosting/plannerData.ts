import {
  serverEditionIndex,
  publicServerEdition,
} from "../gameHost/serverEditions";
import {
  billingLive,
  forgeEnrollment,
  orbitEnrollment,
} from "../selfHosted/availability";
import { softwareCheckoutEnabled } from "../selfHosted/billing";
import { machineGames as hostGames, machineId } from "./hostGames";
import { panelControls } from "./panelControls";
import { publicSizing } from "./sizingReview";
import { MIN_SETTLED_SAMPLES } from "../communityHosting/resourceMeasurement";
import { normalizeStatus } from "@/lib/catalogStatus";
import { cacheLife, cacheTag } from "next/cache";
import dbConnect from "@/lib/db";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { HOSTING_TIER_TAG, loadPublicTier } from "./publicTier";
import { HOSTING_TIER_KEYS } from "./tier";
import { regionalOffers } from "./regionalOffers";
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
  genres?: string[];
  aliases?: string[];
  slug: string;
  title: string;
  edition: string;
  name: string;
  /** What the control panel can change in this game's server. */
  panel?: string[];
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
  cacheTag(
    HOSTING_TIER_TAG,
    "hosting-inventory",
    "catalog",
    "games",
    "editions",
  );
  try {
    await dbConnect();
    const tiers = await Promise.all(
      HOSTING_TIER_KEYS.map((key) => loadPublicTier(key)),
    );
    const regions = await Promise.all(
      tiers.map(async ({ tier, live }) => {
        const packages = tier.packages.filter(
          (p) =>
            p.enabled !== false &&
            p.slots > 0 &&
            p.stripePriceId &&
            p.currency?.toLowerCase() === "usd",
        );
        if (!live) return [];
        return (await regionalOffers(tier)).map(({ region, offers }) => ({
          tier: tier.key,
          region,
          offers,
          reviewed: Boolean(tier.arenaRevision),
          packages: tier.salesEnabled && !tier.startsDisabled ? packages : [],
        }));
      }),
    ).then((batches) => batches.flat());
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
      .select("slug title status published coverImage genres playboundSupported")
      .lean();
    const titles = catalog.filter(
      (g) =>
        normalizeStatus(g) === "published" && g.playboundSupported !== false,
    );
    const records = await Edition.find({
      gameSlug: { $in: titles.map((g) => g.slug) },
    })
      .select("gameSlug slug name features status visibility suppressesSeed")
      .lean();
    const editionIndex = serverEditionIndex(records);
    const editions = records.filter(publicServerEdition);
    const games = new Map<string, Workload>();
    const add = (
      key: string,
      slug: string,
      edition: string,
      source: "guide" | "reviewed" | "offer" = "guide",
    ) => {
      if (games.has(key)) return true;
      const title = titles.find((g) => g.slug === slug)?.title;
      const ed =
        source !== "guide"
          ? editionIndex.get(key)
          : editions.find((e) => e.gameSlug === slug && e.slug === edition);
      const profile = profiles.find((p) => p.key === key);
      // Only add implicit guides for independently playable server builds.
      // An inherited tag on a soundtrack or a single-player parent does
      // not create another server. Keep explicit reviewed offers intact.
      if (source === "guide" && (
        (!edition && ["freedoom", "morrowind"].includes(slug)) ||
        (slug === "re-volt-rvgl" && edition !== "rvgl-online") ||
        (slug === "wolfenstein-enemy-territory" && edition === "et-legacy")
      )) return false;
      if (
        source !== "reviewed" &&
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
        (edition && !publicServerEdition(ed)) ||
        // A rotation block can disqualify a guide-only profile. An explicit
        // rental offer uses Create server's eligibility, including on legacy plans.
        // Reviewed plans also validate the exact recipe and VPS startup.
        (source !== "reviewed" &&
          (isNonDedicatedCatalogGame(slug, title) ||
            (source === "guide" && profile?.verification === "blocked") ||
            HOSTABLE_SLUG_ALIASES[slug]))
      )
        return false;
      const m = profile?.envelope;
      const sample =
        (profile?.sampleCount ?? 0) >= MIN_SETTLED_SAMPLES &&
        profile?.lastSampleAt &&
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
      const record = titles.find((g) => g.slug === slug);
      const cover = record?.coverImage;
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
        panel: panelControls(slug, edition, profile?.recipeSlug),
        aliases,
        genres: [...(record?.genres || [])],
        ...(typeof cover === "string" && /^(https:\/\/|\/(?!\/))/.test(cover)
          ? { cover }
          : {}),
      });
      return true;
    };
    const plans: ArenaPlan[] = [];
    for (const { tier, region, packages, offers, reviewed } of regions) {
      const sizes: Record<string, number[]> = {};
      for (const o of offers)
        if (
          add(
            o.profileKey,
            o.gameSlug,
            o.editionSlug || "",
            reviewed ? "reviewed" : "offer",
          )
        ) {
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
        (Object.hasOwn(hostGames, machineId(ed.gameSlug + ":" + ed.slug)) ||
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
      ...(billingLive() && (await softwareCheckoutEnabled())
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
