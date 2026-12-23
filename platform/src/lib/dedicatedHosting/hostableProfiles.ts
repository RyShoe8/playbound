/**
 * Profiles the admin can offer on a tier: every stored profile, plus a
 * read-only stub for each hostable game (and edition) that has no stored row
 * yet. Without the stubs, a game the agent can host never appears in the
 * subscription game picker until something has written a community profile.
 *
 * Mirrors how the community-hosting screen lists hostable games. Nothing here
 * writes, and paid hosting can run from a stub using the game recipe and
 * default resource estimate. A community profile is optional for paid hosting;
 * it is created separately when an operator configures Community Hosting.
 */
import { trialFor, rentalTrial } from "@/lib/gameHost/stagingGames";
import dbConnect from "@/lib/db";
import Edition from "@/lib/models/Edition";
import CatalogGame from "@/lib/models/CatalogGame";
import { DEDICATED_ONLY_GAMES, HOSTABLE_SLUGS, HOSTABLE_SLUG_ALIASES, getPartyHostableGame } from "@/lib/gameHost/catalog";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import { normalizeStatus } from "@/lib/catalogStatus";
import { OPENRA_HOSTED_EDITIONS } from "./tier";
import { editions as seedEditions } from "@/lib/data/editions";

/** Every game the admin can put on a tier: hostable everywhere, plus the paid-plan-only games. */
function tierSlugs(): string[] {
  return ["unfortunate-spacemen", "alien-swarm", "rollercoaster-tycoon", ...HOSTABLE_SLUGS.filter((slug) => !HOSTABLE_SLUG_ALIASES[slug]), ...Object.keys(DEDICATED_ONLY_GAMES).filter(slug => slug !== "rimworld-together" && slug !== "open-fortress" && slug !== "battlefield-1943-reborn" && slug !== "quake-ii-original"), "rimworld", "battlefield-1943", "quake-ii-enhanced"];
}

export type EditionRef = { gameSlug: string; slug: string; name?: string; features?: string[]; isDefault?: boolean };
export type StoredProfileRef = { key: string; gameSlug: string; editionSlug?: string | null };
export type CatalogGameRef = { maxPlayers?: number | null; slug: string; title: string; status?: string; published?: boolean };

/** The VPS reports recipe readiness. The website's compiled recipe list can lag
 * a newly deployed agent, so it must not narrow this set in admin pickers. */
export function readyGameHostSlugs(
  gameStatus: Record<string, { ready: boolean }> | undefined,
  aliases: Readonly<Record<string, string>>,
): Set<string> {
  return new Set(Object.entries(gameStatus || {})
    .filter(([slug, status]) => status.ready && !aliases[slug])
    .map(([slug]) => slug));
}

/** Totem Arts servers accept only the matching stock client. */
const BASE_ONLY = new Set(["renegade-x", "firestorm"]);

/** The shared admin enrollment gate. Files, publication and edition support
 * are independent: a game can be visible in VPS testing long before it appears
 * in Community Hosting or a paid subscription's available-game picker. */
export function readyPublishedHostableCatalog(
  games: CatalogGameRef[], editions: EditionRef[], stored: StoredProfileRef[], readySlugs: ReadonlySet<string>
): { games: CatalogGameRef[]; editions: EditionRef[] } {
  const eligibleGames = games.filter((game) => !isNonDedicatedCatalogGame(game.slug, game.title) && normalizeStatus(game) === "published" && (readySlugs.has(game.slug) || editions.some(e => e.gameSlug === game.slug && readySlugs.has(rentalTrial(game.slug, e.slug)?.slug || getPartyHostableGame(game.slug, e.slug)?.slug || ""))));
  const allowed = new Set(eligibleGames.map((game) => game.slug));
  const storedKeys = new Set(stored.map((profile) => profile.key));
  const eligibleEditions = editions.filter((edition) => !BASE_ONLY.has(edition.gameSlug) && allowed.has(edition.gameSlug) && (!trialFor(edition.gameSlug, edition.slug) || rentalTrial(edition.gameSlug, edition.slug)) &&
    readySlugs.has(rentalTrial(edition.gameSlug, edition.slug)?.slug || getPartyHostableGame(edition.gameSlug, edition.slug)?.slug || edition.gameSlug) &&
    (!["deus-ex-goty-edition", "soldier-of-fortune-platinum-edition", "battlefield-1943", "quake-ii-enhanced", "star-wars-jedi-knight-ii"].includes(edition.gameSlug) || Boolean(getPartyHostableGame(edition.gameSlug, edition.slug))) &&
    !edition.isDefault && edition.slug !== "official" && edition.slug !== "base" &&
    (rentalTrial(edition.gameSlug, edition.slug) || (edition.gameSlug === "star-wars-jedi-knight-ii" && edition.slug === "jk2mv") || edition.features?.includes("Dedicated Servers") || storedKeys.has(`${edition.gameSlug}:${edition.slug}`) || (edition.gameSlug === "openra" && OPENRA_HOSTED_EDITIONS.has(edition.slug)) || (edition.gameSlug === "rimworld" && edition.slug === "rimworld-together") || (edition.gameSlug === "deus-ex-goty-edition" && ["hx-coop", "playbound-hx-coop"].includes(edition.slug)) || (edition.gameSlug === "soldier-of-fortune-platinum-edition" && edition.slug === "openmerc")));
  return { games: eligibleGames, editions: eligibleEditions };
}
export type ProfileStub = {
  key: string;
  gameSlug: string;
  editionSlug: string | null;
  recipeSlug: string;
};

export function hostableProfileStubs(stored: StoredProfileRef[], editions: EditionRef[], catalogSlugs = tierSlugs()): ProfileStub[] {
  const storedKeys = new Set(stored.map((p) => p.key));
  const storedPairs = new Set(stored.map((p) => `${p.gameSlug}:${p.editionSlug || ""}`));
  const slugs = catalogSlugs;
  const stubs: ProfileStub[] = [];
  const add = (gameSlug: string, editionSlug: string | null) => {
    if (BASE_ONLY.has(gameSlug) && editionSlug) return;
    const key = `${gameSlug}:${editionSlug || "base"}`;
    if (storedKeys.has(key) || storedPairs.has(`${gameSlug}:${editionSlug || ""}`)) return;
    storedKeys.add(key);
    const rental = rentalTrial(gameSlug, editionSlug);
    if (trialFor(gameSlug, editionSlug) && !rental) return;
    stubs.push({ key, gameSlug, editionSlug, recipeSlug: rental?.slug || getPartyHostableGame(gameSlug, editionSlug)?.slug || gameSlug });
  };
  for (const slug of slugs) {
    if (!["alien-swarm", "rollercoaster-tycoon", "rimworld", "deus-ex-goty-edition", "battlefield-1943", "quake-ii-enhanced"].includes(slug)) add(slug, null);
    // "official"/"base" editions are the base game, already added above.
    for (const edition of editions) if (edition.gameSlug === slug && edition.slug !== "official" && edition.slug !== "base" && (!["deus-ex-goty-edition", "soldier-of-fortune-platinum-edition", "battlefield-1943", "quake-ii-enhanced", "star-wars-jedi-knight-ii"].includes(slug) || getPartyHostableGame(slug, edition.slug))) add(slug, edition.slug);
  }
  return stubs;
}

/** Non-archived, non-hidden editions of hostable games, from the database. */
export async function loadHostableEditionRefs(): Promise<EditionRef[]> {
  const slugs = (await loadHostableCatalogRefs()).map((game) => game.slug);
  await dbConnect();
  const rows = await Edition.find({
    gameSlug: { $in: slugs },
    status: { $ne: "archived" },
    visibility: { $ne: "hidden" },
  }).select({ gameSlug: 1, slug: 1, name: 1, features: 1, isDefault: 1, suppressesSeed: 1 }).lean();
  const stored = rows.filter((e) => !(e as { suppressesSeed?: boolean }).suppressesSeed).map((e) => ({ gameSlug: e.gameSlug, slug: e.slug, name: e.name, features: e.features, isDefault: e.isDefault }));
  // The edition page already uses the seed as a fallback until its DB row is
  // materialized. Keep the hosting picker consistent for this exact new build.
  const original = seedEditions.find((e) => e.gameSlug === "quake-ii-enhanced" && e.slug === "original");
  if (original && slugs.includes(original.gameSlug) && !rows.some((e) => e.gameSlug === original.gameSlug && e.slug === original.slug)) {
    stored.push({ gameSlug: original.gameSlug, slug: original.slug, name: original.name, features: original.features ?? [], isDefault: false });
  }
  return stored;
}

export async function loadHostableCatalogRefs(): Promise<CatalogGameRef[]> {
  await dbConnect();
  const rows = await CatalogGame.find({ $or: [{ slug: { $in: tierSlugs() } }, { features: "Dedicated Servers" }] })
    .select("slug title status published").lean() as CatalogGameRef[];
  return rows.filter((game) => !isNonDedicatedCatalogGame(game.slug, game.title));
}
