import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import CatalogMod from "@/lib/models/CatalogMod";
import { mods as seedMods } from "@/lib/data/mods";
import { mongoVisibleFilter } from "@/lib/catalogStatus";
import { instanceMemo } from "@/lib/instanceMemo";
import { catalogDocumentPath, officialEditionBasePath } from "@/lib/catalogRouteGuard";
import type { Game } from "@/lib/data/types";

const publicModSeeds = new Set(seedMods.filter((m) => m.published).map((m) => m.slug));

/** Strict reads: never manufacture absence from a failed Mongo connection. */
export const catalogRouteInventory = () => instanceMemo("catalog-route-inventory", 20_000, () => unstable_cache(async () => {
  await dbConnect();
  const [games, mods] = await Promise.all([
    CatalogGame.find(mongoVisibleFilter()).select("-_id slug previousSlugs").lean(),
    CatalogMod.find({}).select("-_id slug status published").lean(),
  ]);
  const paths = new Set<string>();
  for (const game of games) {
    for (const slug of [game.slug, ...(game.previousSlugs || [])]) paths.add(`/games/${slug}`);
  }
  const occupied = new Set(mods.map((m) => String(m.slug)));
  for (const mod of mods) {
    if (mod.status === "published" || (mod.status === undefined && mod.published === true)) paths.add(`/mods/${mod.slug}`);
  }
  for (const slug of publicModSeeds) if (!occupied.has(slug)) paths.add(`/mods/${slug}`);
  return [...paths].filter((p) => catalogDocumentPath(p) === p);
}, ["catalog-route-inventory-v1"], { revalidate: 300, tags: ["catalog", "mods"] })());

export async function catalogRouteExists(path: string): Promise<boolean> {
  await dbConnect();
  const [, kind, slug] = path.split("/");
  if (kind === "games") {
    return Boolean(await CatalogGame.exists({ $and: [mongoVisibleFilter(), { $or: [{ slug }, { previousSlugs: slug }] }] }));
  }
  const doc = await CatalogMod.findOne({ slug }).select("status published").lean();
  return doc ? doc.status === "published" || (doc.status === undefined && doc.published === true) : publicModSeeds.has(slug);
}

export async function catalogOfficialRedirect(path: string): Promise<string | null> {
  const base = officialEditionBasePath(path);
  if (!base) return null;
  await dbConnect();
  const game = await CatalogGame.findOne({ $and: [mongoVisibleFilter(), { slug: base.slice("/games/".length) }] })
    .select("slug launcherInstall browserPlayable steamAppId installSteps")
    .lean<Pick<Game, "slug" | "launcherInstall" | "browserPlayable" | "steamAppId" | "installSteps">>();
  if (!game) return null;
  const { hasSyntheticOfficialEdition } = await import("@/lib/editions");
  return await hasSyntheticOfficialEdition(game) ? base : null;
}
