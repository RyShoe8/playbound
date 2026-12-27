import { unstable_cache } from "next/cache";
import type { ModLaunchConfig } from "./modLaunchConfig";
import type { PipelineStage } from "mongoose";
import dbConnect from "@/lib/db";
import CatalogMod from "@/lib/models/CatalogMod";
import type { GameArt, GameFaq, InstallStep } from "@/lib/data/types";
import { mongoVisibleFilter, normalizeStatus, type CatalogStatus } from "@/lib/catalogStatus";
import type { ModHardwareRequirements } from "@/lib/hardware/types";
import { mods as seedMods } from "@/lib/data/mods";
import ModClassification from "@/lib/models/ModClassification";
import { getDescendantClassificationIds } from "@/lib/modClassifications";
import { canonicalCatalogGameSlug, modBaseGameSlugsForCatalogGame } from "@/lib/catalogGameAliases";
import { listStoredPublicEditionChips } from "@/lib/editions";
import { matchingEdition } from "@/lib/modEditions";
import { canonicalModIn } from "@/lib/modCanonical";
import { modSourceUnavailable, type ModSourceReview } from "@/lib/modSourceReview";

const seedBySlug = new Map(seedMods.map((s) => [s.slug, s]));

function usableSeedMedia(url?: string): string | undefined {
  const value = String(url || "").trim();
  if (!value || value.startsWith("/games/") || value.startsWith("/mods/")) return undefined;
  return value;
}

export type CatalogModPublic = ModSourceReview & {
  launchConfig?: ModLaunchConfig | null;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  baseGameSlug: string;
  /** When set, mod is scoped to one edition; null/absent = base-game-wide. */
  editionSlug?: string | null;
  developerSlug: string;
  developerName?: string;
  canonicalModSlug?: string;
  license: string;
  releaseYear: number;
  sizeMB: number;
  website: string;
  githubRepo?: string;
  downloadKind: "github-zip" | "direct-zip" | "external";
  assetPattern?: string;
  directUrl?: string;
  installerFile?: string;
  archiveSha256?: string;
  installRelativePath: string;
  art: GameArt;
  coverImage?: string;
  screenshots?: string[];
  managedBy: "admin" | "developer";
  status?: CatalogStatus;
  detectedVersion?: string;
  lastVersionCheckAt?: string;
  versionCheckStatus?: string;
  versionCheckNote?: string;
  autoUpdatePinned?: boolean;

  // ── Editorial depth ──────────────────────────────────────────
  // Optional so existing documents stay valid. installSteps and faq are
  // auto-derived at import; longDescription and whatItChanges need a person.
  /** 80+ words of original editorial. Not scraped project copy. */
  longDescription?: string;
  /** What this mod actually does to the base game — the thing people search. */
  whatItChanges?: string;
  /** Base game version compatibility, when it matters. */
  compatibility?: string;
  /** Empty/omit = all desktop OSes. */
  platforms?: ("Windows" | "macOS" | "Linux")[];
  /** Additive structured hardware requirements. */
  hardwareRequirements?: ModHardwareRequirements | null;
  installSteps?: InstallStep[];
  faq?: GameFaq[];
  createdAt?: string;
  updatedAt?: string;
  classificationIds?: string[];
  tags?: string[];
};

/**
 * The only fields a mod card actually renders.
 *
 * Declared as a Pick so a full CatalogModPublic still satisfies it structurally
 * — every existing caller keeps working — while list pages can build genuinely
 * slim objects and keep the rest out of the RSC payload sent to the browser.
 */
export type ModCardMod = Pick<
  CatalogModPublic,
  "slug" | "title" | "tagline" | "baseGameSlug" | "sizeMB" | "license" | "coverImage" | "art" | "platforms"
> & { tags?: string[] };

/** Narrow a mod down to just the card fields, for passing to client components. */
export function toModCard(mod: ModCardMod): ModCardMod {
  return {
    slug: mod.slug,
    title: mod.title,
    tagline: mod.tagline,
    baseGameSlug: mod.baseGameSlug,
    sizeMB: mod.sizeMB,
    license: mod.license,
    coverImage: mod.coverImage,
    art: mod.art,
    platforms: mod.platforms,
    tags: "tags" in mod && Array.isArray(mod.tags) ? mod.tags : undefined,
  };
}

export type ModInstallMeta = {
  launchConfig?: ModLaunchConfig | null;
  /** What the daily version check last saw; the launcher updates installs from it. */
  latestVersion?: string | null;
  slug: string;
  title: string;
  baseGameSlug: string;
  downloadKind: "github-zip" | "direct-zip" | "external";
  repo: string | null;
  assetPattern: string | null;
  url: string | null;
  installerFile?: string;
  archiveSha256?: string;
  installRelativePath: string;
  platforms?: ("Windows" | "macOS" | "Linux")[];
  approxSize: string | null;
  /** Catalog size estimate, so the launcher can show a real bar when a host sends no Content-Length. */
  approxBytes: number | null;
  art: [string, string];
};

type LeanMod = Record<string, unknown>;

function toMod(doc: LeanMod): CatalogModPublic {
  const seed = seedBySlug.get(String(doc.slug));
  return {
    launchConfig: (doc.launchConfig as ModLaunchConfig) ?? null,
    slug: String(doc.slug),
    title: String(doc.title),
    tagline: String(doc.tagline),
    description: String(doc.description) || seed?.description || "",
    baseGameSlug: String(doc.baseGameSlug),
    editionSlug: (doc.editionSlug as string) || null,
    developerSlug: String(doc.developerSlug),
    developerName: (doc.developerName as string) || undefined,
    canonicalModSlug: (doc.canonicalModSlug as string) || undefined,
    sourceReviewStatus: doc.sourceReviewStatus === "unverified" ? "unverified" : null,
    sourceReviewNote: (doc.sourceReviewNote as string) || null,
    license: String(doc.license),
    releaseYear: Number(doc.releaseYear),
    sizeMB: Number(doc.sizeMB),
    website: String(doc.website),
    githubRepo: (doc.githubRepo as string) || undefined,
    downloadKind: (doc.downloadKind as CatalogModPublic["downloadKind"]) || "github-zip",
    assetPattern: (doc.assetPattern as string) || undefined,
    directUrl: (doc.directUrl as string) || undefined,
    installerFile: (doc.installerFile as string) || undefined,
    archiveSha256: (doc.archiveSha256 as string) || undefined,
    installRelativePath: String(doc.installRelativePath ?? "mods"),
    art: (doc.art as GameArt) || seed?.art || { from: "#1e293b", to: "#64748b", icon: "Package" },
    coverImage: (doc.coverImage as string) || usableSeedMedia(seed?.coverImage),
    screenshots: (doc.screenshots as string[])?.length
      ? (doc.screenshots as string[])
      : seed?.screenshots?.map((u) => usableSeedMedia(u)).filter((u): u is string => Boolean(u)),
    managedBy: (doc.managedBy as "admin" | "developer") || "admin",
    status: normalizeStatus(doc),
    detectedVersion: (doc.detectedVersion as string) || undefined,
    lastVersionCheckAt: (doc as { lastVersionCheckAt?: Date }).lastVersionCheckAt
      ? new Date((doc as { lastVersionCheckAt: Date }).lastVersionCheckAt).toISOString()
      : undefined,
    versionCheckStatus: (doc.versionCheckStatus as string) || undefined,
    versionCheckNote: (doc.versionCheckNote as string) || undefined,
    autoUpdatePinned: doc.autoUpdatePinned !== false,

    longDescription: (doc.longDescription as string) || seed?.longDescription,
    whatItChanges: (doc.whatItChanges as string) || seed?.whatItChanges,
    compatibility: (doc.compatibility as string) || seed?.compatibility,
    platforms: Array.isArray(doc.platforms)
      ? (doc.platforms as CatalogModPublic["platforms"])
      : undefined,
    hardwareRequirements: (doc.hardwareRequirements as CatalogModPublic["hardwareRequirements"]) || null,
    installSteps: (doc.installSteps as InstallStep[])?.length
      ? (doc.installSteps as InstallStep[])
      : undefined,
    faq: (doc.faq as GameFaq[])?.length ? (doc.faq as GameFaq[]) : undefined,
    createdAt: doc.createdAt ? new Date(doc.createdAt as Date).toISOString() : seed?.addedAt,
    updatedAt: (doc as { updatedAt?: Date }).updatedAt
      ? new Date((doc as { updatedAt: Date }).updatedAt).toISOString()
      : undefined,
    classificationIds: Array.isArray(doc.classificationIds)
      ? doc.classificationIds.map((id) => String(id))
      : [],
  };
}

function sizeLabel(sizeMB: number): string | null {
  if (!sizeMB) return null;
  return sizeMB >= 1000 ? `~${(sizeMB / 1000).toFixed(1)} GB` : `~${sizeMB} MB`;
}

export function toInstallMeta(mod: CatalogModPublic): ModInstallMeta | null {
  if (modSourceUnavailable(mod)) return null;
  return {
    launchConfig: mod.launchConfig ?? null,
    slug: mod.slug,
    title: mod.title,
    baseGameSlug: mod.baseGameSlug,
    downloadKind: mod.downloadKind,
    repo: mod.githubRepo ?? null,
    assetPattern: mod.assetPattern ?? null,
    url: mod.downloadKind === "direct-zip" || mod.downloadKind === "external" ? mod.directUrl ?? mod.website : null,
    installerFile: mod.installerFile,
    archiveSha256: mod.archiveSha256,
    installRelativePath: mod.installRelativePath || "",
    latestVersion: mod.detectedVersion ?? null,
    platforms: mod.platforms?.length ? mod.platforms : undefined,
    approxSize: sizeLabel(mod.sizeMB),
    approxBytes: Number.isFinite(mod.sizeMB) && mod.sizeMB > 0 ? Math.round(mod.sizeMB * 1024 * 1024) : null,
    art: [mod.art.from, mod.art.to],
  };
}

/**
 * Editorial fields a list/grid view never renders.
 */
const CARD_EXCLUDED_FIELDS = [
  "longDescription",
  "whatItChanges",
  "compatibility",
  "installSteps",
  "faq",
  "hardwareRequirements",
  "screenshots",
] as const;

const CARD_PROJECTION = CARD_EXCLUDED_FIELDS.map((f) => `-${f}`).join(" ");

export type ListModsOptions = {
  /** Retain old identities when resolving a user's existing installed library. */
  includeAliases?: boolean;
  /** Only for resolving previously installed items in a personal library. */
  includeEditionRecords?: boolean;
  baseGameSlug?: string;
  /** null = base-wide only; string = that edition; omit = any edition. */
  editionSlug?: string | null;
  /** Filter by classification slug or ID (includes all descendants) */
  classification?: string;
  includeUnpublished?: boolean;
  includeTesting?: boolean;
  /**
   * "card" omits the heavy editorial fields above. Use it for any grid,
   * listing or count — anything that is not a detail page.
   */
  view?: "full" | "card";
};

/**
 * Cached wrapper around the uncached query below.
 *
 * Reading every visible mod is by far the most expensive query the site makes
 * — measured at ~22s against production for the full list, versus ~2s for a
 * single-game filter, so the cost scales with how many documents come back.
 * Pages that show the whole catalog are also the ones every visitor lands on,
 * and because they call getServerSession they are dynamic and never CDN-cached,
 * so without this each visitor paid that cost from scratch.
 *
 * `includeTesting` is part of the cache key rather than read inside the cached
 * function: cookies are not readable from a cache scope, and testers must not
 * be served the public list (or vice versa) from a shared entry.
 *
 * Invalidated by revalidateTag("mods") wherever a mod is written, so admin
 * edits still show up immediately rather than waiting out the window.
 */
export async function listMods(opts?: ListModsOptions): Promise<CatalogModPublic[]> {
  // Unpublished reads are admin-only and must never serve a cached list.
  if (opts?.includeUnpublished) return listModsUncached(opts);

  const key = JSON.stringify({
    baseGameSlug: opts?.baseGameSlug ?? null,
    editionSlug: opts && "editionSlug" in opts ? opts.editionSlug ?? null : "any",
    classification: opts?.classification ?? null,
    includeTesting: Boolean(opts?.includeTesting),
    view: opts?.view ?? "full",
    includeAliases: Boolean(opts?.includeAliases),
    includeEditionRecords: Boolean(opts?.includeEditionRecords),
  });

  return unstable_cache(() => listModsUncached(opts), ["mods-list-scoped-editions-v2", key], {
    revalidate: 300,
    tags: ["mods", "editions"],
  })();
}

function seedToModPublic(seed: (typeof seedMods)[number]): CatalogModPublic {
  return {
    slug: seed.slug,
    title: seed.title,
    tagline: seed.tagline,
    description: seed.description,
    baseGameSlug: seed.baseGameSlug,
    editionSlug: null,
    developerSlug: seed.developerSlug,
    license: seed.license,
    releaseYear: seed.releaseYear,
    sizeMB: seed.sizeMB,
    website: seed.website,
    githubRepo: seed.githubRepo || undefined,
    downloadKind: seed.downloadKind,
    assetPattern: seed.assetPattern || undefined,
    directUrl: seed.directUrl || undefined,
    installerFile: seed.installerFile,
    archiveSha256: seed.archiveSha256,
    installRelativePath: seed.installRelativePath || "mods",
    art: seed.art || { from: "#1e293b", to: "#64748b", icon: "Package" },
    coverImage: usableSeedMedia(seed.coverImage),
    screenshots: seed.screenshots?.map((u) => usableSeedMedia(u)).filter((u): u is string => Boolean(u)),
    managedBy: seed.managedBy || "admin",
    status: seed.published ? "published" : "draft",
    autoUpdatePinned: true,
    longDescription: seed.longDescription,
    whatItChanges: seed.whatItChanges,
    compatibility: seed.compatibility,
    platforms: seed.platforms,
    installSteps: seed.installSteps,
    faq: seed.faq,
    createdAt: seed.addedAt,
    tags: [],
  };
}

async function listModsUncached(opts?: ListModsOptions): Promise<CatalogModPublic[]> {
  let dbMods: CatalogModPublic[] = [];
  const existingDbSlugs = new Set<string>();
  // Seed records have neither an edition nor classification IDs.
  const allowSeeds = !opts?.editionSlug && !opts?.classification;
  try {
    await dbConnect();

    // Track all existing mod slugs in MongoDB within scope so that
    // draft/testing/archived documents in MongoDB are NEVER resurrected from seedMods.
    const allowedBaseSlugs = opts?.baseGameSlug
      ? modBaseGameSlugsForCatalogGame(opts.baseGameSlug)
      : null;
    const slugScopeFilter = allowedBaseSlugs
      ? allowedBaseSlugs.length === 1
        ? { baseGameSlug: allowedBaseSlugs[0] }
        : { baseGameSlug: { $in: allowedBaseSlugs } }
      : {};
    const parts: Record<string, unknown>[] = allowedBaseSlugs ? [slugScopeFilter] : [];
    if (opts && "editionSlug" in opts) {
      // null matches both explicit null and missing field (legacy docs).
      parts.push({ editionSlug: opts.editionSlug ?? null });
    }
    if (opts?.classification) {
      const descendantIds = await getDescendantClassificationIds(opts.classification);
      parts.push({ classificationIds: { $in: descendantIds } });
    }
    if (!opts?.includeUnpublished) {
      parts.push(mongoVisibleFilter({ includeTesting: Boolean(opts?.includeTesting) }));
    }
    const filter =
      parts.length === 0 ? {} : parts.length === 1 ? parts[0]! : { $and: parts };
    const query = CatalogMod.find(filter).sort({ title: 1 });
    if (opts?.view === "card") query.select(CARD_PROJECTION);
    // Preserve the hidden slugs even when the visible query fails.
    const [existingDbDocs, visible] = await Promise.allSettled([
      allowSeeds ? CatalogMod.find(slugScopeFilter, { slug: 1 }).lean() : [],
      query.lean(),
    ]);
    if (existingDbDocs.status === "rejected") throw existingDbDocs.reason;
    for (const d of existingDbDocs.value) {
      if (d.slug) existingDbSlugs.add(String(d.slug));
    }
    if (visible.status === "rejected") throw visible.reason;
    const docs = visible.value;

    const classifications = docs.some(doc => doc.classificationIds?.length)
      ? await ModClassification.find({ isActive: true }, { _id: 1, name: 1 }).lean()
      : [];
    const classMap = new Map<string, string>();
    for (const c of classifications) {
      classMap.set(String(c._id), c.name);
    }

    dbMods = docs.map((d) => {
      const mod = toMod(d as LeanMod);
      if (mod.classificationIds?.length) {
        mod.tags = mod.classificationIds.map((id) => classMap.get(id)).filter(Boolean) as string[];
      }
      return mod;
    });
  } catch (err) {
    console.error("[mods] listMods failed:", err);
  }

  // Include seed mods that are not in MongoDB.
  // The database is the source of truth. If a mod exists in MongoDB under ANY status
  // (e.g. draft), it must never be resurrected from seedMods.
  const storedSlugs = new Set([...dbMods.map((m) => m.slug), ...existingDbSlugs]);
  const allowedBaseSlugsSet = opts?.baseGameSlug
    ? new Set(modBaseGameSlugsForCatalogGame(opts.baseGameSlug))
    : null;

  const matchingSeeds = (allowSeeds ? seedMods : [])
    .filter((s) => {
      if (storedSlugs.has(s.slug)) return false;
      if (!opts?.includeUnpublished && !s.published) return false;
      if (allowedBaseSlugsSet && !allowedBaseSlugsSet.has(s.baseGameSlug)) return false;
      return true;
    })
    .map(seedToModPublic);

  dbMods = [...dbMods, ...matchingSeeds];

  const bySlug = new Map(dbMods.map((mod) => [mod.slug, mod]));
  const editions = opts?.includeUnpublished || opts?.includeEditionRecords
    ? undefined
    : await listStoredPublicEditionChips([...new Set(dbMods.map(m => canonicalCatalogGameSlug(m.baseGameSlug)))]);
  return dbMods
    .filter((mod) => !editions || !matchingEdition(mod, editions))
    .filter((mod) => opts?.includeUnpublished || opts?.includeAliases || !modSourceUnavailable(mod))
    .filter((mod) => opts?.includeUnpublished || opts?.includeAliases || canonicalModIn(mod, bySlug).slug === mod.slug)
    .sort((a, b) => a.title.localeCompare(b.title));
}

export async function listAllMods(): Promise<
  (CatalogModPublic & {
    published: boolean;
    status: CatalogStatus;
    updatedAt?: string;
    ownerUserId?: string | null;
  })[]
> {
  let dbMods: (CatalogModPublic & {
    published: boolean;
    status: CatalogStatus;
    updatedAt?: string;
    ownerUserId?: string | null;
  })[] = [];
  try {
    await dbConnect();
    const docs = await CatalogMod.find({}).sort({ updatedAt: -1 }).lean();
    dbMods = docs.map((d) => {
      const lean = d as LeanMod;
      const status = normalizeStatus(lean);
      return {
        ...toMod(lean),
        published: status === "published",
        status,
        updatedAt: (d as { updatedAt?: Date }).updatedAt
          ? new Date((d as { updatedAt: Date }).updatedAt).toISOString()
          : undefined,
        managedBy: (lean.managedBy as "admin" | "developer") || "admin",
        ownerUserId: lean.ownerUserId ? String(lean.ownerUserId) : null,
      };
    });
  } catch (err) {
    console.error("[mods] listAllMods failed:", err);
  }

  const storedSlugs = new Set(dbMods.map((m) => m.slug));
  const matchingSeeds = seedMods
    .filter((s) => !storedSlugs.has(s.slug))
    .map((s) => ({
      ...seedToModPublic(s),
      published: s.published,
      status: (s.published ? "published" : "draft") as CatalogStatus,
      managedBy: (s.managedBy || "admin") as "admin" | "developer",
      ownerUserId: null,
    }));
  dbMods = [...dbMods, ...matchingSeeds];

  return dbMods;
}

export async function getMod(
  slug: string,
  opts?: { includeUnpublished?: boolean; includeTesting?: boolean }
): Promise<CatalogModPublic | undefined> {
  // Offline development only. Never substitute seeds for a failed database request.
  if (process.env.NODE_ENV === "development" && !process.env.MONGODB_URI) {
    const seed = seedBySlug.get(slug);
    return seed?.published ? seedToModPublic(seed) : undefined;
  }
  let docExistsInMongo = false;
  try {
    await dbConnect();
    const doc = await CatalogMod.findOne({ slug }).lean();
    if (doc) {
      docExistsInMongo = true;
      const lean = doc as LeanMod;
      const status = normalizeStatus(lean);
      const isVisible =
        opts?.includeUnpublished ||
        status === "published" ||
        (opts?.includeTesting && (status === "testing" || Boolean(doc.inTesting)));

      if (isVisible) {
        const mod = toMod(lean);
        if (mod.classificationIds?.length) {
          const classifications = await ModClassification.find(
            { _id: { $in: mod.classificationIds } },
            { name: 1 }
          ).lean();
          mod.tags = classifications.map((c) => c.name);
        }
        return mod;
      }
      // Mod exists in MongoDB but is draft/non-visible: do NOT fall back to seed!
      return undefined;
    }
  } catch (err) {
    console.error("[mods] getMod failed:", err);
    throw err;
  }

  // Only fall back to seed if the mod does NOT exist in MongoDB at all
  if (!docExistsInMongo) {
    const seed = seedBySlug.get(slug);
    if (seed && (opts?.includeUnpublished || seed.published)) {
      return seedToModPublic(seed);
    }
  }

  return undefined;
}

export async function modsForGame(
  baseGameSlug: string,
  opts?: { includeTesting?: boolean }
): Promise<CatalogModPublic[]> {
  // Base game page: prefer mods that are not edition-scoped.
  return listMods({
    baseGameSlug,
    editionSlug: null,
    includeUnpublished: false,
    includeTesting: opts?.includeTesting,
  });
}

/** Mods tagged for a specific edition (edition page mods tab). */
export async function modsForEdition(
  baseGameSlug: string,
  editionSlug: string,
  opts?: { includeTesting?: boolean }
): Promise<CatalogModPublic[]> {
  return listMods({
    baseGameSlug,
    editionSlug,
    includeUnpublished: false,
    includeTesting: opts?.includeTesting,
  });
}

export async function getModAdmin(slug: string) {
  try {
    await dbConnect();
    const doc = await CatalogMod.findOne({ slug }).lean();
    if (doc) return doc;
  } catch (err) {
    console.error("[mods] getModAdmin failed:", err);
  }
  return null;
}

async function computeModCounts(includeUnpublished?: boolean): Promise<[string, number][]> {
  const counts = new Map<string, number>();
  try {
    await dbConnect();
    const pipeline: PipelineStage[] = [];
    if (!includeUnpublished) {
      pipeline.push({ $match: mongoVisibleFilter({ includeTesting: false }) });
    }
    pipeline.push({ $group: { _id: "$baseGameSlug", count: { $sum: 1 } } });
    const rows = await CatalogMod.aggregate<{ _id: string; count: number }>(pipeline);
    for (const r of rows) {
      counts.set(r._id, r.count);
    }
  } catch (err) {
    console.error("[mods] counts failed:", err);
  }
  return Array.from(counts.entries());
}

export async function modCountsByGame(opts?: {
  includeUnpublished?: boolean;
}): Promise<Map<string, number>> {
  const includeUnpublished = Boolean(opts?.includeUnpublished);
  const entries = await unstable_cache(
    () => computeModCounts(includeUnpublished),
    ["admin-mod-counts", String(includeUnpublished)],
    {
      revalidate: 60,
      tags: ["mods"],
    }
  )();
  return new Map(entries);
}
