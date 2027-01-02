import { frontierEnabled } from "@/lib/dedicatedHosting/frontierEnabled";
import { MIN_RENTAL_PLAYERS, rentalPlayerLimit } from "@/lib/gameHost/playerLimits";
/**
 * PlayBound Dedicated tier configuration: load (with 1.0 defaults), validate
 * slot sizes, and decide which server profiles a tier offers.
 */
import dbConnect from "@/lib/db";
import DedicatedHostingTier from "@/lib/models/DedicatedHostingTier";
import { enrolledRentalKeys, trialByProfile } from "../gameHost/stagingGames";
import { PLAYER_LIMIT_RECIPES } from "@/lib/communityHosting/reconcile";

export const BASIC_TIER_KEY = "basic";
export const HOSTING_TIER_KEYS = ["basic", "pro", "extreme"] as const;
export type HostingTierKey = (typeof HOSTING_TIER_KEYS)[number];

export function lowerHostingTiers(key: HostingTierKey): HostingTierKey[] {
  return key === "extreme" ? ["basic", "pro"] : key === "pro" ? ["basic"] : [];
}

/** The Basic 1.0 launch defaults. Everything here is editable in /admin/hosting. */
export const BASIC_DEFAULTS = {
  key: BASIC_TIER_KEY,
  name: "PlayBound Dedicated Basic",
  description:
    "Your slots. Your servers. Your games. Run one big server or several smaller ones, switch between supported games whenever you want, and manage everything through PlayBound.",
  salesEnabled: false,
  regions: [{ key: "us-central", label: "US Central", salesEnabled: true, latitude: 32.7767, longitude: -96.7970 }],
  packages: [
    { slots: 4, priceCents: 799, order: 0 },
    { slots: 8, priceCents: 1299, order: 1 },
    { slots: 12, priceCents: 1799, order: 2 },
    { slots: 16, priceCents: 2299, order: 3 },
    { slots: 24, priceCents: 3199, order: 4 },
    { slots: 32, priceCents: 3999, order: 5 },
  ],
  // Launch catalog. OpenRA editions are added per edition profile in admin.
  games: ["assaultcube", "bombsquad", "openra", "openttd", "xonotic", "hedgewars", "mindustry", "supertuxkart", "warzone-2100", "re-volt-rvgl", "vintage-story"]
    .map((slug) => ({ profileKey: `${slug}:base`, supportedRegions: ["us-central"] })),
};

export type TierGame = {
  profileKey: string;
  enabled: boolean;
  newServerCreationEnabled: boolean;
  existingServerStartEnabled: boolean;
  supportedRegions: string[];
  allowedMods: string[];
  adminNote?: string | null;
};

export type HostingTier = {
  arenaRevision?: string;
  key: string;
  name: string;
  description: string;
  salesEnabled: boolean;
  startsDisabled: boolean;
  resourceClass: { key: string; slotsPerUnit: number; memoryMbPerUnit: number; cpuPerUnit: number; storageGbPerUnit: number };
  minAllocation: number;
  allocationIncrement: number;
  maxSlotsSold: number;
  maxSavedServers: number;
  backupRetention: number;
  paymentGraceHours: number;
  cancellationRetentionDays: number;
  safetyReservePercent: number;
  regions: Array<{ key: string; label: string; salesEnabled: boolean; latitude?: number | null; longitude?: number | null }>;
  packages: Array<{ slots: number; priceCents: number; currency: string; enabled: boolean; order: number; stripePriceId: string | null }>;
  stripeProductId: string | null;
  games: TierGame[];
};

/** Client-submitted Stripe IDs are never trusted. An existing ID survives only
 * when the commercial terms that created it are unchanged. */
export function preservedPackagePrices(previous: HostingTier, incoming: HostingTier["packages"]): HostingTier["packages"] {
  return incoming.map((pkg) => {
    const old = previous.packages.find((x) => x.slots === pkg.slots && x.priceCents === pkg.priceCents && x.currency.toLowerCase() === pkg.currency.toLowerCase());
    return { ...pkg, stripePriceId: old?.stripePriceId ?? null };
  });
}

/**
 * The tier as stored, or the launch defaults if admin has never saved it.
 *
 * Reading never writes: the storefront is prerendered at build time and a
 * build must not touch the database. The row is created by the first admin
 * save (saveTier).
 */
const enrolledProfiles = [
  ...enrolledRentalKeys.filter(key => key !== "unfortunate-spacemen:base"),
  "valheim:base",
  "openspades:base", "unreal-tournament:base", "fistful-of-frags:base",
  "no-more-room-in-hell:base", "star-wars-jedi-knight-ii:base", "star-wars-jedi-knight-ii:jk2mv",
  // Each stays closed while its catalog entry has a dedicatedServerPending note.
  "pirates-vikings-and-knights-ii:base", "pre-fortress-2:base", "dystopia:base", "soldat:base", "cs2d:base", "cube-2-sauerbraten:base", "srb2:base", "dr-robotniks-ring-racers:base", "nazi-zombies-portable:base",
];

export function withEnrolledRooms(tier: HostingTier): HostingTier {
  const additions = tier.key===BASIC_TIER_KEY ? enrolledProfiles : tier.key==="pro" ? ["project-zomboid:base"] : tier.key==="extreme" ? ["satisfactory:base","aneurism-iv:base"] : [];
  const canRunSpacemen = (tier.key === "pro" || tier.key === "extreme") &&
    tier.resourceClass?.key === "rooms_" + tier.key && tier.resourceClass.memoryMbPerUnit >= 3072;
  if (canRunSpacemen) additions.push("unfortunate-spacemen:base");
  // Existing admin selections, including disabled profiles, take precedence.
  const eligibleArma = tier.key === "extreme" && tier.resourceClass?.key === "rooms_extreme" &&
    tier.resourceClass.cpuPerUnit >= 2 && tier.resourceClass.memoryMbPerUnit >= 4096;
  const eligibleRX = eligibleArma && tier.resourceClass.memoryMbPerUnit >= 8192;
  const eligibleFirestorm = eligibleArma && tier.resourceClass.memoryMbPerUnit >= 6144;
  if (eligibleRX) additions.push("renegade-x:base");
  if (eligibleFirestorm) additions.push("firestorm:base");
  const games=tier.games
    .filter(g => !g.profileKey.startsWith("monster-hunter-frontier:") || (eligibleArma && g.profileKey === "monster-hunter-frontier:base" && frontierEnabled()))
    .filter(g => !g.profileKey.startsWith("renegade-x:") || (eligibleRX && g.profileKey === "renegade-x:base"))
    .filter(g => !g.profileKey.startsWith("firestorm:") || (eligibleFirestorm && g.profileKey === "firestorm:base"))
    .filter(g => canRunSpacemen || g.profileKey !== "unfortunate-spacemen:base").filter(g => !g.profileKey.startsWith("arma-3:") || (eligibleArma && g.profileKey === "arma-3:base"));
  if (eligibleArma && !games.some(g=>g.profileKey==="arma-3:base")) {
    games.push({profileKey:"arma-3:base",enabled:true,newServerCreationEnabled:true,existingServerStartEnabled:true,supportedRegions:["us-central"],allowedMods:[]});
  }
  if(tier.resourceClass?.key==="rooms_extreme")for(const slug of ["rust","7-days-to-die","palworld","ark-survival-evolved","enshrouded"]){
    const profileKey=slug+":base";
    if(!games.some(g=>g.profileKey===profileKey))games.push({profileKey,enabled:true,newServerCreationEnabled:true,existingServerStartEnabled:true,supportedRegions:["us-central"],allowedMods:[]});
  }
  for(const profileKey of additions){
    if(!games.some(g=>g.profileKey===profileKey)) games.push({profileKey,enabled:true,
      newServerCreationEnabled:true,existingServerStartEnabled:true,supportedRegions:["us-central"],allowedMods:[]});
  }
  return {...tier,games};
}

async function getStoredTier(key: string): Promise<HostingTier> {
  await dbConnect();
  const doc = await DedicatedHostingTier.findOne({ key }).lean();
  if (doc) {
    const tier = JSON.parse(JSON.stringify(doc)) as HostingTier;
    // The original Basic row predates map coordinates. Use Dallas for this
    // known VPS region until an admin saves its precise location in the DB.
    tier.regions = tier.regions.map((region) => region.key === "us-central" && region.latitude == null && region.longitude == null
      ? { ...region, latitude: 32.7767, longitude: -96.7970 }
      : region);
    return withEnrolledRooms(tier);
  }
  // Materialise schema defaults without saving, so the shape is always complete.
  const draft = new DedicatedHostingTier(key === BASIC_TIER_KEY ? BASIC_DEFAULTS : {
    key,
    name: `PlayBound Dedicated ${key === "pro" ? "Pro" : "Extreme"}`,
    salesEnabled: false,
    games: [],
  }).toObject();
  return withEnrolledRooms(JSON.parse(JSON.stringify(draft)) as HostingTier);
}

/** Every lower plan's games are available on higher plans, even before those
 * higher plans have a saved database row. Reads never write tier documents. */
export async function getTier(key = BASIC_TIER_KEY): Promise<HostingTier> {
  await dbConnect();
  const {activePolicy}=await import("./arenaStore");
  const policy=await activePolicy();
  if(!policy)return legacyTier(key);
  const [{projectGames},{loadServerInventory},tier]=await Promise.all([import("./arenaPolicy"),import("../gameHost/catalogSnapshot"),getStoredTier(key)]);
  const snapshot=await loadServerInventory();
  const games=projectGames(policy,tier,snapshot.ready).map(g=>({...g,
    newServerCreationEnabled:g.newServerCreationEnabled&&(!g.supportedRegions.length||g.supportedRegions.includes(snapshot.region)),
    supportedRegions:[snapshot.region]}));
  return {...tier,arenaRevision:policy.revision,games};
}
export async function legacyTier(key = BASIC_TIER_KEY): Promise<HostingTier> {
  let tier = await getStoredTier(key);
  if (!HOSTING_TIER_KEYS.includes(key as HostingTierKey)) return tier;
  for (const lowerKey of lowerHostingTiers(key as HostingTierKey)) {
    tier = { ...tier, games: inheritTierGames(tier, (await getStoredTier(lowerKey)).games) };
  }
  return tier;
}

/** Admin save: write the whole tier, creating it on first save. */
export async function saveTier(key: string, values: Partial<HostingTier>): Promise<HostingTier> {
  await dbConnect();
  const current = (await getStoredTier(key)) as HostingTier & Record<string, unknown>;
  const merged: Record<string, unknown> = { ...current, ...values, key };
  if ((!Object.hasOwn(values,"games") && await DedicatedHostingTier.exists({key})) || await (await import("./arenaStore")).activePolicy()) delete merged.games;
  delete merged.arenaRevision;
  for (const field of ["_id", "__v", "createdAt", "updatedAt"]) delete merged[field];
  await DedicatedHostingTier.updateOne({ key }, { $set: merged }, { upsert: true, runValidators: true });
  return getTier(key);
}

/** A lower tier's selection and availability also apply to every higher tier. */
export function inheritTierGames(higher: HostingTier, selected: TierGame[]): TierGame[] {
  const byKey = new Map(higher.games.map((game) => [game.profileKey, game]));
  for (const game of selected.filter((entry) => entry.enabled)) {
    const existing = byKey.get(game.profileKey);
    if (existing) {
      const newServerCreationEnabled = existing.newServerCreationEnabled || game.newServerCreationEnabled;
      const existingServerStartEnabled = existing.existingServerStartEnabled || game.existingServerStartEnabled;
      if (!existing.enabled || existing.newServerCreationEnabled !== newServerCreationEnabled ||
        existing.existingServerStartEnabled !== existingServerStartEnabled) {
        byKey.set(game.profileKey, { ...existing, enabled: true, newServerCreationEnabled, existingServerStartEnabled });
      }
      continue;
    }
    byKey.set(game.profileKey, {
      ...game,
      supportedRegions: higher.regions.map((region) => region.key),
    });
  }
  return [...byKey.values()];
}

export async function retainLowerTierSelections(key: HostingTierKey, tier: HostingTier): Promise<TierGame[]> {
  let next = tier;
  for (const lowerKey of lowerHostingTiers(key)) {
    const lower = await getTier(lowerKey);
    next = { ...next, games: inheritTierGames(next, lower.games) };
  }
  return next.games;
}

/**
 * Whether the agent can actually hold a server to its slot count.
 *
 * A slot only means something if player N+1 is refused. Recipes outside this
 * list start without a PlayBound-enforced cap; admin sees that flagged on the
 * tier's game list rather than it being hidden.
 */
export function slotCapEnforced(recipeSlug: string): boolean {
  return PLAYER_LIMIT_RECIPES.has(recipeSlug) || enrolledRentalKeys.some(key => trialByProfile.get(key)?.slug === recipeSlug);
}

/** Any whole number of purchased slots is valid, up to the game's verified cap. */
export function allowedSlotSizes(tier: HostingTier, game: TierGame, purchasedSlots: number, gameMaxPlayers?: number | null): number[] {
  const max = Math.min(tier.maxSlotsSold, purchasedSlots, rentalPlayerLimit(game.profileKey, gameMaxPlayers));
  if (game.profileKey === "valheim:base") return max >= 10 ? [10] : [];
  return Array.from({ length: Math.max(0, Math.floor(max) - MIN_RENTAL_PLAYERS + 1) }, (_, i) => i + MIN_RENTAL_PLAYERS);
}

export function tierGame(tier: HostingTier, profileKey: string): TierGame | null {
  const explicit = tier.games.find((g) => g.profileKey === profileKey);
  if (explicit) return explicit;
  if(tier.arenaRevision)return null;
  // OpenRA's supported server editions share the base recipe and package.
  // An explicit edition row in admin still overrides this inheritance.
  if (profileKey.startsWith("openra:") && OPENRA_HOSTED_EDITIONS.has(profileKey.slice("openra:".length))) {
    const base = tier.games.find((g) => g.profileKey === "openra:base");
    return base ? { ...base, profileKey } : null;
  }
  return null;
}

export const OPENRA_HOSTED_EDITIONS = new Set(["combined-arms", "tiberian-dawn-hd", "openhv", "ra2", "romanovs-vengeance", "crystallized-nexus"]);
