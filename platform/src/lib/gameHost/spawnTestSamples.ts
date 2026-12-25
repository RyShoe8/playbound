import dbConnect from "@/lib/db";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { startupProfileKey } from "./serverCapacity";
import { HOSTABLE_SLUG_ALIASES } from "@/lib/gameHost/catalog";
import { recordResourceSample, type MeasuredSample } from "@/lib/communityHosting/samples";
import type { LastSpawnTestEntry, SpawnTestResult } from "@/lib/gameHost/client";

/** Last VPS reading can predate database sample recording. Keep it separate from saved samples. */
export function lastStartupReading(entry?: LastSpawnTestEntry): { cpuCores: number; ramBytes: number; at: string } | null {
  const cpuCores = entry?.resources?.cpuCores;
  const ramBytes = entry?.resources?.rssBytes;
  if (!entry?.ok || !Number.isFinite(cpuCores) || cpuCores == null || cpuCores < 0 ||
    !Number.isFinite(ramBytes) || ramBytes == null || ramBytes <= 0 ||
    !entry.at || !Number.isFinite(Date.parse(entry.at))) return null;
  return { cpuCores, ramBytes, at: entry.at };
}

/** A failed batch may still contain successful, independently measured starts. */
export function startupSamples(result: SpawnTestResult, requestedSlug?: string): (MeasuredSample & { recipeSlug: string })[] {
  if (result.results && requestedSlug) return [];
  const entries = result.results
    ? Object.entries(result.results)
    : result.gameSlug && result.gameSlug === requestedSlug ? [[result.gameSlug, result] as const] : [];
  return entries.flatMap(([slug, test]) => {
    const resources = test.resources;
    if (!test.ok || test.skipped || resources?.available === false || (test.gameSlug && test.gameSlug !== slug) ||
      !/^[a-z0-9_-]+$/.test(slug) || HOSTABLE_SLUG_ALIASES[slug] ||
      !resources || !Number.isFinite(resources.rssBytes) || (resources.rssBytes ?? 0) <= 0 ||
      !Number.isFinite(resources.cpuCores) || (resources.cpuCores ?? -1) < 0) return [];
    return [{
      recipeSlug: slug, profileKey: startupProfileKey(slug), observedAt: new Date(), players: null,
      cpuCores: resources.cpuCores!, ramBytes: resources.rssBytes!,
      phase: "startup" as const, source: "audit" as const,
      ...(Number.isFinite(resources.sampleIntervalMs) && (resources.sampleIntervalMs ?? 0) > 0
        ? { sampleIntervalMs: resources.sampleIntervalMs } : {}),
      ...(Number.isInteger(resources.processCount) && (resources.processCount ?? 0) > 0
        ? { processCount: resources.processCount } : {}),
      ...(resources.scope === "process-group" ? { scope: resources.scope } : {}),
    }];
  });
}

/** Insert only operational profiles; existing verification and automation flags are untouched. */
export async function recordSpawnTestSamples(result: SpawnTestResult, requestedSlug?: string): Promise<number> {
  const samples = startupSamples(result, requestedSlug);
  if (!samples.length) return 0;
  await dbConnect();
  const slugs = samples.map((sample) => sample.profileKey.split(":")[0]);
  const catalog = await CatalogGame.find({ slug: { $in: slugs } }).select({ slug: 1 }).lean();
  const known = new Set(catalog.map((game) => game.slug));
  const pairs = samples.flatMap(({ profileKey }) => {
    const [gameSlug, slug] = profileKey.split(":");
    return slug !== "base" && known.has(gameSlug) ? [{ gameSlug, slug }] : [];
  });
  const editions = pairs.length ? await Edition.find({
    $or: pairs, status: "active", suppressesSeed: { $ne: true },
  }).select({ gameSlug: 1, slug: 1 }).lean() : [];
  const knownEditions = new Set(editions.map(ed => ed.gameSlug + ":" + ed.slug));
  let recorded = 0;
  for (const { recipeSlug, ...sample } of samples) {
    const [slug, edition] = sample.profileKey.split(":");
    if (!known.has(slug)) continue;
    const editionSlug = edition === "base" ? null : edition;
    if (editionSlug && !knownEditions.has(sample.profileKey)) continue;
    await CommunityServerProfile.updateOne({ key: sample.profileKey }, {
      $setOnInsert: {
        key: sample.profileKey, gameSlug: slug, editionSlug, recipeSlug,
        enabled: false, rotationEligible: false, verification: "testing",
        queryVerified: false, joinVerified: false,
      },
    }, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
    if (await recordResourceSample(sample)) recorded++;
  }
  return recorded;
}
