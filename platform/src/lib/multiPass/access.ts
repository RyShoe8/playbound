import { ownedStoreKey } from "@/lib/ownedStoreGames";
import { baseInstalledFrom } from "@/lib/editionInstalled";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { membership, Purchases } from "./store";

export async function exclusiveLibrary(userId: string | null, active: boolean) {
  await dbConnect();
  const games = await CatalogGame.find({
    multiPassExclusive: true,
    status: "published",
  })
    .select("slug title coverImage")
    .lean<{ slug: string; title: string; coverImage?: string }[]>();
  const owned = new Set(
    userId ? await Purchases.distinct("slug", { userId }) : [],
  );
  return games.map(({ slug, title, coverImage }) => ({
    slug,
    title,
    coverImage,
    owned: owned.has(slug),
    included: active || owned.has(slug),
  }));
}

export async function mayPlay(id: string | null, slug: string) {
  if (!id) return false;
  return (
    (await membership(id)).active ||
    !!(await Purchases.exists({ userId: id, slug }))
  );
}

export {privatePackage} from "./packages";

// These signals are for showing a party shortcut only. A user's own store
// import or install record can never unlock a private PlayBound download.
export async function partyOwned(id: string | null) {
  if (!id) return [];
  await dbConnect();
  const { default: Library } = await import("@/lib/models/LibraryEntry");
  const { default: Stores } = await import("@/lib/models/OwnedStoreLibrary");
  const { default: Devices } = await import(
    "@/lib/models/ImportedDeviceLibrary"
  );
  const [installed, stores, devices] = await Promise.all([
    Library.find({ userId: id, installed: true })
      .select("gameSlug editionSlug installedEditions")
      .lean<
        {
          gameSlug: string;
          editionSlug?: string;
          installedEditions?: string[];
        }[]
      >(),
    Stores.find({ userId: id })
      .select("games.store games.id")
      .lean<{ games: { store: string; id: string }[] }[]>(),
    Devices.find({ userId: id })
      .select("games.slug")
      .lean<{ games: { slug: string }[] }[]>(),
  ]);
  const slugs = new Set<string>();
  const ids = {
    steam: new Set<string>(),
    epic: new Set<string>(),
    gog: new Set<string>(),
  };
  function remember(store: string, id: string) {
    if (!store || !id) return;
    const key = ownedStoreKey(store);
    if (key === "steam" || key === "gog" || key === "epic") ids[key].add(id);
  }
  const add = (slug: string) => {
    if (!slug) return;
    slugs.add(slug);
    const match = /^custom-(steam|epic|gog)-(.+)$/.exec(slug);
    if (match) remember(match[1], match[2]);
  };
  installed
    .filter((r) =>
      baseInstalledFrom(r, ["base", "official", "default", "__base__"]),
    )
    .forEach((r) => add(r.gameSlug));
  devices.forEach((d) => d.games.forEach((g) => add(g.slug)));
  stores.forEach((s) => s.games.forEach((g) => remember(g.store, g.id)));
  if (ids.steam.size || ids.gog.size || ids.epic.size) {
    const steam = [...ids.steam];
    const matched = await CatalogGame.distinct("slug", {
      $or: [
        { steamAppId: { $in: steam } },
        { "launcherInstall.steamAppId": { $in: steam } },
        { "externalIds.steam": { $in: steam } },
        { "externalIds.gog": { $in: [...ids.gog] } },
        { "externalIds.epic": { $in: [...ids.epic] } },
      ],
    });
    matched.forEach(add);
  }
  return [...slugs];
}

export async function canEnterGame(slug: string, id: string | null) {
  await dbConnect();
  if (
    !(await CatalogGame.exists({
      slug: slug.toLowerCase(),
      multiPassExclusive: true,
    }))
  )
    return true;
  return mayPlay(id, slug.toLowerCase());
}
