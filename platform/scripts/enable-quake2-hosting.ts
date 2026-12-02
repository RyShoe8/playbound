/** One-time, exact-key enrollment of Quake II Original. Dry-run by default. */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const [{ default: dbConnect }, { default: DedicatedHostingTier }, { default: CatalogGame }, { default: Edition }, { normalizeStatus }, { editions }] = await Promise.all([
    import("../src/lib/db"),
    import("../src/lib/models/DedicatedHostingTier"),
    import("../src/lib/models/CatalogGame"),
    import("../src/lib/models/Edition"),
    import("../src/lib/catalogStatus"),
    import("../src/lib/data/editions"),
  ]);
  await dbConnect();
  const parentSlug = "quake-ii-enhanced";
  const editionSlug = "original";
  const profileKey = `${parentSlug}:${editionSlug}`;
  const seed = editions.find((row) => row.gameSlug === parentSlug && row.slug === editionSlug);
  if (!seed || !seed.features?.includes("Dedicated Servers")) throw new Error("Exact Quake II Original seed is missing its dedicated-server feature");
  const [game, existingEdition, tier] = await Promise.all([
    CatalogGame.findOne({ slug: parentSlug }).select("_id slug status published").lean(),
    Edition.findOne({ gameSlug: parentSlug, slug: editionSlug }).select("slug gameSlug features status visibility suppressesSeed").lean(),
    DedicatedHostingTier.findOne({ key: "basic" }).select("_id key regions games").lean(),
  ]);
  if (!game || normalizeStatus(game) !== "published") throw new Error("Quake II parent game is not published; no changes made");
  if (!tier) throw new Error("Saved Basic hosting tier is missing; no changes made");
  if (existingEdition && (existingEdition.suppressesSeed || existingEdition.status === "archived" || existingEdition.visibility === "hidden" || !existingEdition.features?.includes("Dedicated Servers"))) {
    throw new Error("Stored Original edition needs admin review; no changes made");
  }
  const regions: string[] = tier.regions.map((region: { key: string }) => region.key);
  if (!regions.length) throw new Error("Basic tier has no regions; no changes made");
  const alreadyEnrolled = tier.games.some((entry: { profileKey: string }) => entry.profileKey === profileKey);
  const entry = {
    profileKey,
    enabled: true,
    newServerCreationEnabled: true,
    existingServerStartEnabled: true,
    supportedRegions: regions,
    allowedMods: [],
    adminNote: "Original 1997 Quake II client required. The Enhanced 2023 client uses a different multiplayer protocol.",
  };
  if (!process.argv.includes("--apply")) {
    console.log(JSON.stringify({ edition: existingEdition ? "already stored" : "create exact seed row", basic: alreadyEnrolled ? "already enrolled" : entry, action: "dry-run" }, null, 2));
    return;
  }
  if (!existingEdition) {
    await Edition.create({ ...seed, gameId: game._id });
  }
  if (!alreadyEnrolled) {
    const result = await DedicatedHostingTier.updateOne(
      { _id: tier._id, key: "basic", "games.profileKey": { $ne: profileKey } },
      { $push: { games: entry } },
      { runValidators: true },
    );
    if (result.modifiedCount !== 1) throw new Error("Basic tier changed during enrollment; review its current games");
  }
  console.log(JSON.stringify({ edition: profileKey, basic: alreadyEnrolled ? "already enrolled" : "enrolled", action: "applied" }));
}

main().then(() => process.exit(0)).catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });
