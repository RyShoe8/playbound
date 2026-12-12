/**
 * Read-only export of what PlayBound adds to each game and stored edition,
 * for writing the "PlayBound" paragraph of long descriptions from real data.
 *
 * Uses the same read paths as the game pages (getGame, listEditionsForGame,
 * the launcher enhancement derivation and the Connect host modes), so every
 * claim matches what the site shows. No database writes. Excludes URLs,
 * credentials and user data.
 */
import { mkdir, writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import dbConnect from "../src/lib/db";
import CatalogGame from "../src/lib/models/CatalogGame";
import EditionModel from "../src/lib/models/Edition";
import ControlProfile from "../src/lib/models/ControlProfile";
import { getGame } from "../src/lib/catalog";
import { listAllEditions, listEditionsForGame } from "../src/lib/editions";
import { deriveEditionEnhancements, deriveGameEnhancements } from "../src/lib/launcherEnhancements";
import { canUseCouch, canUseDedicated, couchOnlyGameSlugs, hostModesFor } from "../src/lib/multiplayer/hostModes";
import { supportsLauncherParty } from "../src/lib/multiplayer/support";
import { getMultiplayerAdapter } from "../src/lib/multiplayer/adapters";
import { multiplayerFaqAnswer } from "../src/lib/multiplayerFaq";
import { hasServerProvider } from "../src/lib/servers/registry";
import { refreshCatalogIntegrations } from "../src/lib/integrations/overlayLoader";
import ServerListSnapshot from "../src/lib/models/ServerListSnapshot";

const OUT = process.argv[2] || "../docs/catalog-reviews/playbound-features.json";

async function coverage() {
  const rows = await ControlProfile.find({ status: "verified", antiCheatCompatibility: "verified", inputStrategy: "keyboard_mouse" })
    .select("gameSlug editionSlug").lean();
  const out: Record<string, { base: boolean; editionSlugs: string[] }> = {};
  for (const row of rows) {
    const slug = String(row.gameSlug || "");
    if (!slug) continue;
    const entry = (out[slug] ||= { base: false, editionSlugs: [] });
    if (row.editionSlug) entry.editionSlugs.push(String(row.editionSlug));
    else entry.base = true;
  }
  return out;
}

const pick = (e: { key: string; title: string; detail: string; editions?: string[]; platforms?: string[] }) =>
  ({ key: e.key, title: e.title, detail: e.detail, ...(e.editions ? { editions: e.editions } : {}), ...(e.platforms ? { platforms: e.platforms } : {}) });

async function main() {
  await dbConnect();
  await refreshCatalogIntegrations();
  const cov = await coverage();
  const countSnapshots = new Map((await ServerListSnapshot.find({}).select("slug totals error okAt fetchedAt").lean())
    .map(row => [String(row.slug), { totals: row.totals ?? null, failed: Boolean(row.error), okAt: row.okAt ?? null, fetchedAt: row.fetchedAt ?? null }]));
  const couchOnly = new Set(couchOnlyGameSlugs());
  const docs = await CatalogGame.find({ $or: [
    { status: { $in: ["published", "ready", "testing"] } },
    { status: { $exists: false }, published: true },
  ] }).select("slug status longDescription steamAppId integrations").sort({ slug: 1 }).lean();
  const storedEditions = await EditionModel.find({ gameSlug: { $in: docs.map((d) => d.slug) } })
    .select("gameSlug slug longDescription status visibility").lean();
  // Editions with no long text get their stored editorial fields too, so a full entry can be written against them.
  const EDITORIAL = "shortDescription description whyWePickedIt bestFor notFor features platforms tags languages links developerName developerSlug credits license releaseYear version faq firstPlaySteps multiplayerGamingSteps requirements hasControllerSupport";
  const blankEditorial = new Map((await EditionModel.find({ gameSlug: { $in: docs.map((d) => d.slug) }, $or: [{ longDescription: null }, { longDescription: "" }] })
    .select(`gameSlug slug ${EDITORIAL}`).lean()).map((e) => [`${e.gameSlug}/${e.slug}`, e]));
  const storedLd = new Map(storedEditions.map((e) => [`${e.gameSlug}/${e.slug}`, e]));
  // Hidden editions are not in a game's public list, but they have pages and text too.
  const allStored = await listAllEditions(true);
  const games = [];
  const editions = [];
  for (const doc of docs) {
    const slug = String(doc.slug);
    const game = await getGame(slug, { includeTesting: true });
    if (!game) { games.push({ slug, status: doc.status, missing: true }); continue; }
    const listed = await listEditionsForGame(game);
    const listedKeys = new Set(listed.map((e) => e.slug));
    const eds = [...listed, ...allStored.filter((e) => e.gameSlug === slug && !listedKeys.has(e.slug))];
    const profile = cov[slug] ?? null;
    const adapter = getMultiplayerAdapter(slug);
    games.push({
      slug, title: game.title, status: doc.status ?? "published",
      playerCountAudit: {
        steamAppId: doc.steamAppId ?? null,
        providerRegistered: hasServerProvider(slug),
        snapshot: countSnapshots.get(slug) ?? null,
        configuredCounter: (doc.integrations as { playerCounter?: unknown } | undefined)?.playerCounter ?? null,
      },
      longDescription: doc.longDescription ?? "",
      platforms: game.platforms, features: game.features,
      launchMethods: game.launchMethods, browserPlayable: game.browserPlayable ?? false,
      install: game.launcherInstall ? { enabled: Boolean(game.launcherInstall.enabled), kind: game.launcherInstall.kind ?? null } : null,
      hasControllerSupport: game.hasControllerSupport ?? null, maxPlayers: game.maxPlayers ?? null,
      enhancements: deriveGameEnhancements({ game, editions: listed, controlProfiles: profile }).map(pick),
      connect: {
        party: supportsLauncherParty(game), adapter: adapter.adapterType ?? null,
        hostModes: hostModesFor(slug), couch: canUseCouch(slug), couchOnly: couchOnly.has(slug),
      },
      multiplayerFaq: multiplayerFaqAnswer(game),
      editions: eds.map((e) => ({ slug: e.slug, name: e.name, stored: storedLd.has(`${slug}/${e.slug}`), isDefault: e.isDefault, virtual: e.virtual, visibility: e.visibility, status: e.status, type: e.type })),
    });
    for (const e of eds) {
      const stored = storedLd.get(`${slug}/${e.slug}`);
      if (!stored) continue;
      editions.push({
        key: `${slug}/${e.slug}`, name: e.name, gameTitle: game.title, gameStatus: doc.status ?? "published",
        status: e.status, visibility: e.visibility, type: e.type, isDefault: e.isDefault, installMethod: e.installMethod,
        platforms: e.platforms, features: e.features, hasControllerSupport: e.hasControllerSupport,
        longDescription: stored.longDescription ?? "",
        enhancements: deriveEditionEnhancements({ game, edition: e, controlProfiles: profile }).map(pick),
        browserPlayable: e.installMethod === "browser", links: Object.keys(e.links ?? {}),
        connect: { hostModes: hostModesFor(slug, e.slug), dedicatedForEdition: canUseDedicated(slug, e.slug) },
        ...(blankEditorial.has(`${slug}/${e.slug}`) ? { storedEditorial: (({ _id, gameSlug, slug: _s, ...rest }) => rest)(blankEditorial.get(`${slug}/${e.slug}`) as Record<string, unknown>) } : {}),
      });
    }
  }
  // Stored editions the merged list dropped (retired/hidden filters) still have text worth knowing about.
  const seen = new Set(editions.map((e) => e.key));
  const orphans = storedEditions.filter((e) => !seen.has(`${e.gameSlug}/${e.slug}`))
    .map((e) => ({ key: `${e.gameSlug}/${e.slug}`, status: e.status, visibility: e.visibility, hasText: Boolean(e.longDescription) }));
  await mkdir(new URL(".", `file://${process.cwd()}/${OUT}`).pathname, { recursive: true });
  await writeFile(OUT, JSON.stringify({ capturedAt: new Date().toISOString(), games, editions, orphans }, null, 2) + "\n");
  console.log(`Exported ${games.length} games, ${editions.length} editions, ${orphans.length} unmerged stored editions; no writes.`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => mongoose.disconnect());
