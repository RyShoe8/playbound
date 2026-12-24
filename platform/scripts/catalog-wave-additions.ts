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
  thatOneThing: true, whyWePickedIt: true, longDescription: true,
}).extend({ status: z.enum(["draft", "playtest"]) }).strict();

// The key is the only place a manifest can specify identity. State and ownership
// are assigned here, never inherited from a model's public defaults.
const edition = z.strictObject({
  name: z.string(), shortDescription: z.string(), description: z.string(),
  isStandalone: z.boolean(), platforms: z.array(z.string()), links: z.record(z.string(), z.string()),
  installConfig: z.strictObject({ playbound_installer: z.record(z.string(), z.unknown()) }),
  firstPlaySteps: z.array(z.strictObject({ platform: z.literal("all"), text: z.string() })),
  version: z.string(), license: z.string(), verificationNote: z.string(),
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
    if (op.insert.isStandalone
      ? recipe.kind !== "direct-zip" || recipe.requiresBaseDir || !recipe.url
      : recipe.kind !== "locate-then-zip" || recipe.requiresBaseDir !== true || !recipe.overlayUrl) {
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
      "gameSlug gameId slug name visibility isStandalone verified isDefault").session(session).lean();
    const already = new Set<string>();
    for (const row of games) {
      const names = new Set([row.title, row.slug, ...row.aliases].map(normalize).filter(Boolean));
      const url = urlKey(row.website);
      for (const old of previous) {
        const sameUrl = [old.website, old.gogStoreUrl, old.androidStoreUrl].some(v => {
          try { return v && urlKey(v) === url; } catch { return false; }
        });
        if (old.slug === row.slug && old.title === row.title && sameUrl && old.status === row.status && old.published === false) {
          already.add(row.slug);
          continue;
        }
        if (sameUrl || (row.steamAppId && row.steamAppId === old.steamAppId) ||
            [old.slug, old.title, ...(old.previousSlugs ?? []), ...(old.aliases ?? [])].some(v => v && names.has(normalize(v)))) {
          throw new Error("Game identity conflict for " + row.slug + " with " + old.slug);
        }
      }
    }
    // A fully committed batch may be retried if GitHub failed to clear the
    // pending file. Never attach new children to a pre-existing game.
    if (already.size === games.length && editions.every(row => existing.some(old =>
      old.gameSlug === row.gameSlug && old.slug === row.slug && old.name === row.name &&
      old.visibility === "hidden" && !old.verified && !old.isDefault && old.isStandalone === row.isStandalone &&
      String(old.gameId) === String(previous.find(g => g.slug === row.gameSlug)?._id)))) return "already present";
    if (already.size || existing.length) throw new Error("Existing catalog records overlap this batch. No inserts allowed.");

    await CatalogGame.insertMany(games, { session, ordered: true });
    if (editions.length) await Edition.insertMany(editions, { session, ordered: true });
    for (const row of games) {
      if (!await CatalogGame.exists({ _id: row._id, slug: row.slug, title: row.title, status: row.status, published: false, complete: false }).session(session))
        throw new Error("Game read-back failed for " + row.slug);
    }
    for (const row of editions) {
      if (!await Edition.exists({ _id: row._id, gameSlug: row.gameSlug, gameId: row.gameId, slug: row.slug,
        status: "coming_soon", visibility: "hidden", verified: false, isDefault: false, isStandalone: row.isStandalone,
        "installConfig.playbound_installer.kind": row.installConfig.playbound_installer.kind }).session(session))
        throw new Error("Edition read-back failed for " + row.slug);
    }
    return "inserted and verified";
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}
