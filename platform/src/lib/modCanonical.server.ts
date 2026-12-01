import { unstable_cache } from "next/cache";
import { instanceMemo } from "@/lib/instanceMemo";
import dbConnect from "@/lib/db";
import CatalogMod from "@/lib/models/CatalogMod";
import { mongoVisibleFilter } from "@/lib/catalogStatus";
import { getMod, type CatalogModPublic } from "@/lib/mods";
import { canonicalModIn, type ModIdentity } from "@/lib/modCanonical";

const references = () => instanceMemo("mod-canonical-references", 20_000, () => unstable_cache(async () => {
  await dbConnect();
  return await CatalogMod.find({ $and: [mongoVisibleFilter(), { canonicalModSlug: { $type: "string", $ne: "" } }] })
    .select("-_id slug baseGameSlug canonicalModSlug").lean() as unknown as ModIdentity[];
}, ["mod-canonical-references"], { revalidate: 300, tags: ["mods"] })());

export async function modCanonicalContext(mod: CatalogModPublic) {
  const fallback = { canonical: mod, communitySlugs: [mod.slug] };
  if (mod.status && mod.status !== "published") return fallback;
  try {
    const refs = await references();
    const target = mod.canonicalModSlug ? await getMod(mod.canonicalModSlug) : mod;
    if (!target) return fallback;
    const canonical = canonicalModIn(mod, new Map([[target.slug, target]]));
    const communitySlugs = [canonical.slug, ...refs.filter((ref) =>
      ref.canonicalModSlug === canonical.slug && ref.baseGameSlug === canonical.baseGameSlug && !canonical.canonicalModSlug
    ).map((ref) => ref.slug)];
    return { canonical, communitySlugs: [...new Set(communitySlugs)] };
  } catch {
    // An unavailable identity lookup must not hide a page or its own posts.
    return fallback;
  }
}
