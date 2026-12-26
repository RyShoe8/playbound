/** New records only. No patch operations, seed data or publication transitions. */
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { gamePayloadSchema, withDefaultArt } from "../src/lib/gamePayload";
import { editionPayloadSchema } from "../src/lib/editionPayload";
import { modPayloadSchema, withDefaultModArt } from "../src/lib/modPayload";
import CatalogGame from "../src/lib/models/CatalogGame";
import Edition from "../src/lib/models/Edition";
import CatalogMod from "../src/lib/models/CatalogMod";

const slug = z.string().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const game = gamePayloadSchema.pick({
  title: true, tagline: true, description: true, developerSlug: true, developerName: true,
  genres: true, tags: true, aliases: true, license: true, releaseYear: true, sizeMB: true,
  platforms: true, features: true, maxPlayers: true, launchMethods: true, website: true,
  steamAppId: true, androidStoreUrl: true, access: true, coverImage: true, screenshots: true,
  videos: true, systemRequirements: true, hardwareRequirements: true, launcherInstall: true,
  installSteps: true, faq: true, bestFor: true, notFor: true, comparableTo: true,
  thatOneThing: true, whyWePickedIt: true, longDescription: true, engine: true,
  qualityBar: true, firstPlaySteps: true, soundtrack: true,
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
  hardwareRequirements: page.hardwareRequirements, languages: page.languages.optional(),
  developerSlug: page.developerSlug, developerName: page.developerName, credits: page.credits.optional(),
  longDescription: page.longDescription, whyWePickedIt: page.whyWePickedIt,
  bestFor: page.bestFor.optional(), notFor: page.notFor.optional(), faq: page.faq.optional(),
  sortOrder: page.sortOrder.optional(), multiplayerGamingSteps: page.multiplayerGamingSteps.optional(),
});
// A mod joins a game that is already in the catalog.
const mod = modPayloadSchema.pick({
  title: true, tagline: true, description: true, baseGameSlug: true, developerSlug: true, developerName: true,
  license: true, releaseYear: true, sizeMB: true, website: true, githubRepo: true, directUrl: true,
  archiveSha256: true, installRelativePath: true, coverImage: true, screenshots: true, longDescription: true,
  whatItChanges: true, compatibility: true, platforms: true, installSteps: true, faq: true,
}).extend({ downloadKind: z.literal("direct-zip"), status: z.literal("draft") }).strict();
const manifest = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{5,79}$/),
  mode: z.literal("insert-only"),
  operations: z.array(z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("game"), key: slug, expected: z.null(), insert: game }),
    z.strictObject({ kind: z.literal("edition"), key: z.string(), expected: z.null(),
      existingParentTitle: z.string().trim().min(1).max(180).optional(), release: z.literal("install_verified").optional(), insert: edition }),
    z.strictObject({ kind: z.literal("mod"), key: slug, expected: z.null(), insert: mod }),
  ])).min(1).max(50),
});

const normalize = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
function urlKey(s: string) {
  const url = new URL(s);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Expected a public HTTPS source");
  return url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "") +
    (url.hostname === "play.google.com" ? "?" + url.searchParams.get("id") : "");
}

// A manifest alone cannot authorize a public release. A second, code-reviewed
// approval pins the complete input, including the parent, content and all URLs.
const approvedEditionReleases = new Set<string>([
  "d165d8eb3b32db9c6b59accbbaff00d49d093160ecbed2866ba75234efd8fd32",
]);

export function parseAdditions(raw: unknown) {
  const wave = manifest.parse(raw);
  const keys = new Set<string>(), names = new Set<string>(), urls = new Set<string>();
  const steamIds = new Set<string>();
  for (const op of wave.operations) {
    const target = op.kind === "mod" ? "mod:" + op.key : op.key;
    if (keys.has(target)) throw new Error("Duplicate catalog target " + op.key);
    keys.add(target);
    if (op.kind === "mod") {
      if (!op.insert.directUrl || !op.insert.archiveSha256) throw new Error("A mod needs a pinned download: " + op.key);
      urlKey(op.insert.directUrl);
    }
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
    // An existing parent can be referenced only for a single edition insert.
    if ((op.existingParentTitle ? wave.operations.length !== 1 : !keys.has(parent)) ||
        ["official", "base", "default", parent].includes(child)) {
      throw new Error("Edition requires a named game and distinct edition slug: " + op.key);
    }
    if (op.release && (!op.existingParentTitle ||
        !approvedEditionReleases.has(createHash("sha256").update(JSON.stringify(raw)).digest("hex")))) {
      throw new Error("No matching approval for a public edition insert: " + op.key);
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
    // A project's own setup program, taken from the releases of the repository the page links to.
    const projectSetup = recipe.kind === "github-installer" && recipe.repo && recipe.assetPattern &&
      op.insert.links.github === "https://github.com/" + recipe.repo;
    // A community server's own launcher setup, served over HTTPS from the site the page links to.
    const site = (value: unknown) => new URL(String(value)).hostname.split(".").slice(-2).join(".");
    const serverSetup = recipe.kind === "direct-installer" && recipe.url && op.insert.links.website &&
      site(recipe.url) === site(op.insert.links.website) &&
      Array.isArray(recipe.knownExePaths) && recipe.knownExePaths.length > 0;
    if (recipe.verifiesOwnership === true) {
      const repo = op.insert.links.website;
      const prefix = repo + "/releases/download/v" + op.insert.version + "/";
      if (!op.existingParentTitle || op.insert.isStandalone || recipe.requiresBaseDir || recipe.overlayUrl ||
          !serverSetup || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repo) ||
          !/^\d+\.\d+\.\d+$/.test(op.insert.version) ||
          [recipe.url, recipe.urlMac, recipe.urlLinux].some(url => typeof url !== "string" ||
            !new URL(url).href.startsWith(prefix) || !/^[\w.-]+$/.test(url.slice(prefix.length)))) {
        throw new Error("Invalid ownership-checking installer for " + op.key);
      }
      continue;
    }
    if (op.insert.isStandalone
      ? recipe.requiresBaseDir || !(recipe.kind === "direct-zip" ? recipe.url : projectSetup || serverSetup)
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
      visibility: op.release ? "public" : "hidden", status: op.release ? "active" : "coming_soon",
      verified: !!op.release, isDefault: false, installMethod: "playbound_installer" });
    const parent = games.find(g => g.slug === gameSlug);
    return [new Edition({ ...data, verificationLevel: op.release ?? "untested", gameId: parent?._id }, undefined, { strict: "throw" })];
  });
  const mods = wave.operations.flatMap(op => {
    if (op.kind !== "mod") return [];
    const data = withDefaultModArt(modPayloadSchema.parse({ ...op.insert, slug: op.key, published: false }));
    return [new CatalogMod({ ...op.insert, slug: op.key, art: data.art, published: false, managedBy: "admin" },
      undefined, { strict: "throw" })];
  });
  for (const row of [...games, ...editions, ...mods]) await row.validate();
  const first = wave.operations[0];
  const existingParentTitle = first?.kind === "edition" ? first.existingParentTitle : undefined;
  return { games, editions, mods, existingParentTitle };
}

type Batch = Awaited<ReturnType<typeof prepareAdditions>>;

// Called only after the Action guard. A transaction is mandatory, including
// the read-back. No fallback to sequential writes on unsupported deployments.
export async function insertAdditions({ games, editions, mods, existingParentTitle }: Batch) {
  for (const [model, key] of [[CatalogGame, "slug"], [Edition, "gameSlug,slug"],
    ...(mods.length ? [[CatalogMod, "slug"]] as const : [])] as const) {
    const indexes = await model.collection.indexes();
    if (!indexes.some(i => i.unique && !i.partialFilterExpression && Object.keys(i.key).join(",") === key)) {
      throw new Error("Missing unique catalog index on " + key);
    }
  }
  return mongoose.connection.transaction(async session => {
    // Only identity columns are needed to catch aliases, renamed games and alternate store routes.
    const existingSlug = existingParentTitle ? editions[0].gameSlug : null;
    const previous = await CatalogGame.find(existingSlug ? { slug: existingSlug } : {},
      "slug previousSlugs title aliases website gogStoreUrl androidStoreUrl steamAppId status published"
    ).session(session).lean();
    const existing = await Edition.find(existingSlug ? { gameSlug: existingSlug } : { gameSlug: { $in: games.map(g => g.slug) } },
      "gameSlug gameId slug name status visibility isStandalone verified verificationLevel isDefault links.github version").session(session).lean();
    const already = new Map<string, mongoose.Types.ObjectId>();
    if (existingSlug) {
      const parent = previous.find(g => g.slug === existingSlug && g.title === existingParentTitle &&
        g.published === true && g.status === "published");
      if (!parent) throw new Error("Expected a published parent with the reviewed title for " + existingSlug);
      already.set(existingSlug, parent._id);
    }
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
    // Matching parents are read-only. Require the exact parent ID
    // before skipping an existing edition. Never adopt orphaned children.
    const newGames = games.filter(row => !already.has(row.slug));
    const unmatched = existing.filter(old => (!existingSlug || old.slug === editions[0].slug) &&
      (!already.has(old.gameSlug) || String(already.get(old.gameSlug)) !== String(old.gameId)));
    if (unmatched.length) {
      throw new Error("Unmatched existing edition " + unmatched.map(old => old.gameSlug + "/" + old.slug).join(", "));
    }
    const newEditions = editions.filter(row => {
      const old = existing.find(e => e.gameSlug === row.gameSlug &&
        (e.slug === row.slug || normalize(e.name) === normalize(row.name) || (e.links?.github && e.links.github === row.links.github)));
      if (!old) return true;
      if (old.slug !== row.slug || old.name !== row.name || old.links?.github !== row.links.github ||
          old.visibility !== row.visibility || old.status !== row.status || !!old.verified !== row.verified || old.isDefault ||
          (row.verified && (old.verificationLevel !== row.verificationLevel || old.version !== row.version)) ||
          old.isStandalone !== row.isStandalone) {
        throw new Error("Edition identity conflict for " + row.gameSlug + "/" + row.slug);
      }
      return false;
    });
    for (const row of newEditions) {
      const parentId = already.get(row.gameSlug);
      if (parentId) row.gameId = parentId;
    }

    // Mods only join a game that exists, and never replace or duplicate one.
    const newMods: typeof mods = [];
    for (const row of mods) {
      if (!previous.some(g => g.slug === row.baseGameSlug) && !games.some(g => g.slug === row.baseGameSlug)) {
        throw new Error("Unknown base game for mod " + row.slug);
      }
      const old = await CatalogMod.findOne({ $or: [{ slug: row.slug }, { baseGameSlug: row.baseGameSlug, title: row.title }] },
        "slug title baseGameSlug website status published").session(session).lean() as Record<string, unknown> | null;
      if (!old) { newMods.push(row); continue; }
      if (old.slug !== row.slug || old.title !== row.title || old.baseGameSlug !== row.baseGameSlug ||
          old.website !== row.website || old.status !== "draft" || old.published !== false) {
        throw new Error("Mod identity conflict for " + row.slug);
      }
    }

    if (newGames.length) await CatalogGame.insertMany(newGames, { session, ordered: true });
    if (newEditions.length) await Edition.insertMany(newEditions, { session, ordered: true });
    if (newMods.length) await CatalogMod.insertMany(newMods, { session, ordered: true });
    for (const row of newMods) {
      if (!await CatalogMod.exists({ _id: row._id, slug: row.slug, baseGameSlug: row.baseGameSlug, status: "draft", published: false }).session(session))
        throw new Error("Mod read-back failed for " + row.slug);
    }
    for (const row of newGames) {
      if (!await CatalogGame.exists({ _id: row._id, slug: row.slug, title: row.title, status: row.status, published: false, complete: false }).session(session))
        throw new Error("Game read-back failed for " + row.slug);
    }
    for (const row of newEditions) {
      if (!await Edition.exists({ _id: row._id, gameSlug: row.gameSlug, gameId: row.gameId, slug: row.slug,
        status: row.status, visibility: row.visibility, verified: row.verified, verificationLevel: row.verificationLevel,
        isDefault: false, isStandalone: row.isStandalone,
        ...(existingSlug ? { version: row.version, "installConfig.playbound_installer": row.installConfig.playbound_installer } : {}),
        "installConfig.playbound_installer.kind": row.installConfig.playbound_installer.kind }).session(session))
        throw new Error("Edition read-back failed for " + row.slug);
    }
    return {
      insertedGames: newGames.map(row => row.slug),
      insertedEditions: newEditions.map(row => row.gameSlug + "/" + row.slug),
      insertedMods: newMods.map(row => row.slug as string),
      existingGames: [...already.keys()],
      existingMods: mods.filter(row => !newMods.includes(row)).map(row => row.slug as string),
      existingEditions: editions.filter(row => !newEditions.includes(row)).map(row => row.gameSlug + "/" + row.slug),
    };
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}
