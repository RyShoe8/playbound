/** New records only. No patch operations, seed data or publication transitions. */
import mongoose from "mongoose";
import { z } from "zod";
import { gamePayloadSchema, withDefaultArt } from "../src/lib/gamePayload";
import { editionPayloadSchema } from "../src/lib/editionPayload";
import CatalogGame from "../src/lib/models/CatalogGame";
import Edition from "../src/lib/models/Edition";

const slug = z.string().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const game = gamePayloadSchema.pick({
  title: true, tagline: true, description: true, developerSlug: true, developerName: true,
  genres: true, tags: true, aliases: true, license: true, releaseYear: true, sizeMB: true,
  platforms: true, features: true, maxPlayers: true, launchMethods: true, website: true,
  steamAppId: true, androidStoreUrl: true, access: true, coverImage: true, screenshots: true,
  videos: true, systemRequirements: true, hardwareRequirements: true, launcherInstall: true,
  installSteps: true, faq: true, bestFor: true, notFor: true, comparableTo: true,
  thatOneThing: true, whyWePickedIt: true, longDescription: true, engine: true,
  qualityBar: true, firstPlaySteps: true,
}).extend({ status: z.enum(["draft", "playtest"]) }).strict();

const page = editionPayloadSchema.shape;
// The key is the only place a manifest can specify identity. State and ownership
// are assigned here, never inherited from a model's public defaults.
const edition = z.strictObject({
  name: z.string(), shortDescription: z.string(), description: z.string(),
  isStandalone: z.boolean(), platforms: z.array(z.string()), links: z.record(z.string(), z.string()),
  installConfig: z.strictObject({ playbound_installer: z.record(z.string(), z.unknown()) }),
  firstPlaySteps: z.array(z.strictObject({ platform: z.literal("all"), text: z.string() })),
  version: z.string(), license: z.string(), verificationNote: z.string(),
  // The rest of the edition page. prepareAdditions validates it in full.
  branding: page.branding.optional(), features: page.features.optional(), tags: page.tags.optional(),
  aliases: page.aliases.optional(), requirements: page.requirements, releaseYear: page.releaseYear,
  developerSlug: page.developerSlug, developerName: page.developerName, credits: page.credits.optional(),
  longDescription: page.longDescription, whyWePickedIt: page.whyWePickedIt,
  bestFor: page.bestFor.optional(), notFor: page.notFor.optional(), faq: page.faq.optional(),
  languages: page.languages.optional(), hardwareRequirements: page.hardwareRequirements,
  sortOrder: page.sortOrder.optional(),
});
const manifest = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{5,79}$/),
  mode: z.literal("insert-only"),
  operations: z.array(z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("game"), key: slug, expected: z.null(), insert: game }),
    z.strictObject({ kind: z.literal("edition"), key: z.string(), expected: z.null(), insert: edition }),
  ])).min(1).max(50),
});

const normalize = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
function urlKey(s: string) {
  const url = new URL(s);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Expected a public HTTPS source");
  return url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "") +
    (url.hostname === "play.google.com" ? "?" + url.searchParams.get("id") : "");
}

export function parseAdditions(raw: unknown) {
  const wave = manifest.parse(raw);
  const keys = new Set<string>(), names = new Set<string>(), urls = new Set<string>();
  const steamIds = new Set<string>();
  for (const op of wave.operations) {
    if (keys.has(op.key)) throw new Error("Duplicate catalog target " + op.key);
    keys.add(op.key);
    if (op.kind === "game") {
      const identities = [op.key, op.insert.title, ...op.insert.aliases].map(normalize).filter(Boolean);
      const url = urlKey(op.insert.website), steamId = op.insert.steamAppId;
      if (identities.some(name => names.has(name)) || urls.has(url) || (steamId && steamIds.has(steamId))) {
        throw new Error("Duplicate game identity " + op.key);
      }
      identities.forEach(name => names.add(name));
      urls.add(url);
      if (steamId) steamIds.add(steamId);
    }
  }
  for (const op of wave.operations) {
    if (op.kind !== "edition") continue;
    const [parent, child] = z.tuple([slug, slug]).parse(op.key.split("/"));
    if (!keys.has(parent) || ["official", "base", "default", parent].includes(child)) {
      throw new Error("Edition requires a named game and distinct edition slug: " + op.key);
    }
    const recipe = op.insert.installConfig.playbound_installer;
    for (const [field, value] of Object.entries(recipe)) {
      if ((field.startsWith("url") || field === "overlayUrl") && value) urlKey(String(value));
    }
    for (const addon of Array.isArray(recipe.addons) ? recipe.addons : []) urlKey(String(addon?.url));
    for (const step of Array.isArray(recipe.extraOverlays) ? recipe.extraOverlays : []) urlKey(String(step?.url));
    // Running a mod's own setup program is allowed only for the exact file that was reviewed.
    const ownedBase = recipe.kind === "locate-then-zip" ||
      (recipe.kind === "locate-then-nsis" && /^[a-f0-9]{32}$/i.test(String(recipe.checksumMd5 ?? "")));
    if (op.insert.isStandalone
      ? recipe.kind !== "direct-zip" || recipe.requiresBaseDir || !recipe.url
      : !ownedBase || recipe.requiresBaseDir !== true || !recipe.overlayUrl) {
      throw new Error("Invalid edition base requirement: " + op.key);
    }
  }
  return wave;
}

export async function prepareAdditions(wave: ReturnType<typeof parseAdditions>) {
  const games = wave.operations.flatMap(op => {
    if (op.kind !== "game") return [];
    const data = withDefaultArt(gamePayloadSchema.parse({ ...op.insert, slug: op.key, published: false }));
    // Only persist the reviewed fields plus explicit private defaults.
    const gog = new URL(data.website).hostname === "www.gog.com";
    return [new CatalogGame({ ...op.insert, slug: op.key, art: data.art, published: false,
      ...(gog ? { gogStoreUrl: data.website } : {}), managedBy: "admin", complete: false }, undefined, { strict: "throw" })];
  });
  const editions = wave.operations.flatMap(op => {
    if (op.kind !== "edition") return [];
    const [gameSlug, child] = op.key.split("/");
    const data = editionPayloadSchema.parse({ ...op.insert, gameSlug, slug: child, type: "community",
      visibility: "hidden", status: "coming_soon", verified: false, isDefault: false, installMethod: "playbound_installer" });
    const parent = games.find(g => g.slug === gameSlug)!;
    return [new Edition({ ...data, verificationLevel: "untested", gameId: parent._id }, undefined, { strict: "throw" })];
  });
  for (const row of [...games, ...editions]) await row.validate();
  return { games, editions };
}

type Batch = Awaited<ReturnType<typeof prepareAdditions>>;

// Called only after the Action guard. A transaction is mandatory, including
// the read-back. No fallback to sequential writes on unsupported deployments.
export async function insertAdditions({ games, editions }: Batch) {
  for (const [model, key] of [[CatalogGame, "slug"], [Edition, "gameSlug,slug"]] as const) {
    const indexes = await model.collection.indexes();
    if (!indexes.some(i => i.unique && !i.partialFilterExpression && Object.keys(i.key).join(",") === key)) {
      throw new Error("Missing unique catalog index on " + key);
    }
  }
  return mongoose.connection.transaction(async session => {
    // Only identity columns are needed to catch aliases, renamed games and alternate store routes.
    const previous = await CatalogGame.find({},
      "slug previousSlugs title aliases website gogStoreUrl androidStoreUrl steamAppId status published"
    ).session(session).lean();
    const existing = await Edition.find({ gameSlug: { $in: games.map(g => g.slug) } },
      "gameSlug gameId slug name status visibility isStandalone verified isDefault links.github").session(session).lean();
    const already = new Map<string, mongoose.Types.ObjectId>();
    for (const row of games) {
      const names = new Set([row.title, row.slug, ...row.aliases].map(normalize).filter(Boolean));
      const url = urlKey(row.website);
      for (const old of previous) {
        const sameUrl = [old.website, old.gogStoreUrl, old.androidStoreUrl].some(v => {
          try { return v && urlKey(v) === url; } catch { return false; }
        });
        if (old.slug === row.slug && old.title === row.title && sameUrl && old.status === row.status && old.published === false) {
          already.set(row.slug, old._id);
          continue;
        }
        if (sameUrl || (row.steamAppId && row.steamAppId === old.steamAppId) ||
            [old.slug, old.title, ...(old.previousSlugs ?? []), ...(old.aliases ?? [])].some(v => v && names.has(normalize(v)))) {
          throw new Error("Game identity conflict for " + row.slug + " with " + old.slug);
        }
      }
    }
    // Matching private parents are read-only. Require the exact parent ID
    // before skipping an existing edition. Never adopt orphaned children.
    const newGames = games.filter(row => !already.has(row.slug));
    const unmatched = existing.filter(old => !already.has(old.gameSlug) ||
      String(already.get(old.gameSlug)) !== String(old.gameId));
    if (unmatched.length) {
      throw new Error("Unmatched existing edition " + unmatched.map(old => old.gameSlug + "/" + old.slug).join(", "));
    }
    const newEditions = editions.filter(row => {
      const old = existing.find(e => e.gameSlug === row.gameSlug &&
        (e.slug === row.slug || e.name === row.name || (e.links?.github && e.links.github === row.links.github)));
      if (!old) return true;
      if (old.slug !== row.slug || old.name !== row.name || old.links?.github !== row.links.github ||
          old.visibility !== "hidden" || old.status !== "coming_soon" || old.verified || old.isDefault ||
          old.isStandalone !== row.isStandalone) {
        throw new Error("Edition identity conflict for " + row.gameSlug + "/" + row.slug);
      }
      return false;
    });
    for (const row of newEditions) {
      const parentId = already.get(row.gameSlug);
      if (parentId) row.gameId = parentId;
    }

    if (newGames.length) await CatalogGame.insertMany(newGames, { session, ordered: true });
    if (newEditions.length) await Edition.insertMany(newEditions, { session, ordered: true });
    for (const row of newGames) {
      if (!await CatalogGame.exists({ _id: row._id, slug: row.slug, title: row.title, status: row.status, published: false, complete: false }).session(session))
        throw new Error("Game read-back failed for " + row.slug);
    }
    for (const row of newEditions) {
      if (!await Edition.exists({ _id: row._id, gameSlug: row.gameSlug, gameId: row.gameId, slug: row.slug,
        status: "coming_soon", visibility: "hidden", verified: false, isDefault: false, isStandalone: row.isStandalone,
        "installConfig.playbound_installer.kind": row.installConfig.playbound_installer.kind }).session(session))
        throw new Error("Edition read-back failed for " + row.slug);
    }
    return {
      insertedGames: newGames.map(row => row.slug),
      insertedEditions: newEditions.map(row => row.gameSlug + "/" + row.slug),
      existingGames: [...already.keys()],
      existingEditions: editions.filter(row => !newEditions.includes(row)).map(row => row.gameSlug + "/" + row.slug),
    };
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}
