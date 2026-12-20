import { gameOptions, editionOptions, modOptions } from "@/lib/publicFacts/readiness";
import { readFileSync } from "node:fs";
import { editionPagePath, retiredEditionRedirect } from "@/lib/editionRedirects";
import { documentedSchemes } from "@/lib/controls/types";
import { guideHref } from "@/lib/publicFacts/guides";
import { MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
/** Read only. Run with --fixtures for offline development or --database for public stored records. */
import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import { mongoVisibleFilter } from "@/lib/catalogStatus";
import type { LaunchFixes } from "@/lib/launchFixes";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import type { CatalogModPublic } from "@/lib/mods";
import { checkedDate, comparison, editionForMod, publicEditions, technicalFacts } from "@/lib/publicFacts";
import { modSourceUnavailable } from "@/lib/modSourceReview";

type Inventory = { games: Game[]; editions: Edition[]; mods: CatalogModPublic[] };

async function inventory(mode: string): Promise<Inventory> {
  if (mode === "--fixtures") {
    const { games } = await import("@/lib/data/games");
    const { editions } = await import("@/lib/data/editions");
    const { modsBySlug } = await import("@/lib/data/mods");
    return {
      games: [...new Map(games.map(g => [g.slug, g])).values()],
      editions: editions.filter(e => e.status === "active" && e.visibility === "public") as Edition[],
      mods: [...modsBySlug.values()].filter(m => m.published) as CatalogModPublic[],
    };
  }
  if (mode === "--snapshot") {
    // Local historical projections only. Never synthesize install recipes or merge these into live data.
    const read = (file: string) => JSON.parse(readFileSync("../docs/catalog-reviews/" + file + ".json", "utf8"));
    const editorial = read("editorial-baseline-20261204");
    const features = read("playbound-features");
    const wave = (name: string) => JSON.parse(readFileSync("scripts/catalog-waves/cloud-completion-coverage." + name + ".json", "utf8"));
    const recipes = new Map<string, LaunchFixes>(wave("public").games.map((g: {slug: string; fixes: LaunchFixes}) => [g.slug, g.fixes]));
    const installers = new Map<string, Edition["installConfig"]>();
    for (const group of wave("editions.public").games) {
      for (const edition of group.editions ?? []) {
        if (!edition.virtual && edition.status === "active" && edition.installConfig)
          installers.set(group.gameSlug + "/" + edition.slug, edition.installConfig);
      }
    }
    const indexed = new Map<string, Game>(features.games.map((g: Game) => [g.slug, g]));
    const variants = new Map<string, Edition>(features.editions.map((e: Edition & {key:string}) => [e.key, e]));
    const games = editorial.games.filter((g: Game) => g.status === "published").map((g: Game) => {
      const data = indexed.get(g.slug);
      const fixes = recipes.get(g.slug);
      return { ...g, launcherInstall: fixes ? { fixes } : undefined, features: data?.features, platforms: data?.platforms, maxPlayers: data?.maxPlayers };
    });
    const editions = editorial.editions.filter((e: Edition) => e.status === "active" && e.visibility === "public")
      .map((e: Edition) => {
        const key = e.gameSlug + "/" + e.slug;
        const data = variants.get(key);
        const installConfig = installers.get(key);
        // Multiple configured routes do not identify a primary method.
        const methods = Object.keys(installConfig ?? {});
        return { ...e, installConfig, installMethod: data?.installMethod ?? (methods.length === 1 ? methods[0] : undefined), features: data?.features };
      });
    return { games, editions, mods: [] };
  }
  if (mode !== "--database") throw new Error("Specify --fixtures, --snapshot or --database.");
  loadEnvConfig(process.cwd());
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Set MONGODB_URI for a read-only catalog account.");
  // No model initialization, index creation, seed merge or catalog writes.
  const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    const db = client.db();
    const [games, editions, mods] = await Promise.all([
      db.collection("cataloggames").find(mongoVisibleFilter()).project({ slug: 1, title: 1, sizeMB: 1, access: 1, bestFor: 1, notFor: 1, hardwareRequirements: 1, features: 1, maxPlayers: 1, platforms: 1, license: 1, updatedAt: 1,
        previousSlugs: 1, website: 1, controls: 1, installSteps: 1, launchMethods: 1, systemRequirements: 1,
        "launcherInstall.enabled": 1, "launcherInstall.needsDotNetMajor": 1, "launcherInstall.needsDirectDrawWrapper": 1, "launcherInstall.detectedVersion": 1, "launcherInstall.versionLabel": 1, "launcherInstall.fixes": 1, "launcherInstall.versionCheckStatus": 1, "launcherInstall.lastVersionCheckAt": 1 }).toArray(),
      db.collection("editions").find({ status: "active", visibility: "public", suppressesSeed: { $ne: true } })
        .project({ name: 1, gameSlug: 1, verifiedAt: 1, updatedAt: 1, features: 1, slug: 1, platforms: 1, status: 1, visibility: 1, type: 1,
          "links.wiki": 1, requirements: 1, hardwareRequirements: 1, shortDescription: 1, version: 1, bestFor: 1, notFor: 1, languages: 1, installMethod: 1,
          hasControllerSupport: 1, isStandalone: 1, "installConfig.playbound_installer.fixes": 1,
          "installConfig.playbound_installer.needsDotNetMajor": 1, "installConfig.playbound_installer.needsDirectDrawWrapper": 1, "installConfig.playbound_installer.requiresBaseDir": 1 }).toArray(),
      db.collection("catalogmods").find(mongoVisibleFilter()).project({ slug: 1, updatedAt: 1, detectedVersion: 1, platforms: 1, downloadKind: 1, baseGameSlug: 1, editionSlug: 1,
        hardwareRequirements: 1, sizeMB: 1, "launchConfig.kind": 1, compatibility: 1, versionCheckStatus: 1, lastVersionCheckAt: 1, sourceReviewStatus: 1, canonicalModSlug: 1 }).toArray(),
    ]);
    if (!games.length) throw new Error("No public games found. Check the selected database.");
    return { games, editions, mods } as unknown as Inventory;
  } finally {
    await client.close();
  }
}

async function run() {
  const mode = process.argv[2];
  const { games, editions, mods } = await inventory(mode);
  const rows = games.map(game => {
    const choices = publicEditions(game, editions);
    const related = mods.filter(m => m.baseGameSlug === game.slug && !m.canonicalModSlug);
    const panel = gameOptions(game, choices);
    const facts = [technicalFacts(game), ...choices.map(e => technicalFacts(game, e))];
    const li = game.launcherInstall;
    const url = "/games/" + game.slug;
    const multiplayer = Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug);
    const previous = (game as Game & { previousSlugs?: string[] }).previousSlugs ?? [];
    const byPlatform = (tech: ReturnType<typeof technicalFacts>, platforms: string[]) => (platforms ?? []).map(os => ({
      os, saves: tech.saves.some(s => s.system === os), setup: tech.setup.some(s => s.system === os),
    }));
    return {
      status: game.status, panel: { ready: panel.ready, rows: panel.rows, audience: panel.audience, ownership: panel.ownership, multiplayer: panel.online },
      url, aliases: previous.map(s => "/games/" + s), updated: game.updatedAt, license: game.license,
      sourceHost: URL.canParse(game.website) ? new URL(game.website).hostname : undefined,
      version: li?.detectedVersion || li?.versionLabel, check: li?.versionCheckStatus, systems: byPlatform(facts[0], game.platforms),
      controls: documentedSchemes(game.controls).filter(c => c.supported && c.bindings?.length).map(c => ({
        scheme: c.scheme, layout: c.layout, verified: !!c.verified, sourced: !!c.sourceUrl,
      })),
      requirements: !!game.systemRequirements?.min, multiplayer,
      guides: [guideHref(game, "install"), guideHref(game, "controls"), ...(multiplayer ? ["/play-with-friends/" + game.slug] : [])],
      editionPages: choices.map((e,i) => ({
        panel: (({ready, rows, reference}) => ({ ready, rows, reference }))(editionOptions(game, e, choices.filter(choice => choice !== e))),
        url: editionPagePath(game.slug, e), version: e.version, method: e.installMethod, checked: e.verifiedAt, updated: e.updatedAt,
        systems: byPlatform(facts[i+1], e.platforms?.length ? e.platforms : game.platforms),
      })),
      modPages: related.map(m => ({ url: "/mods/" + m.slug, panel: modOptions(m, game, editionForMod(m, game, choices)), edition: m.editionSlug, held: modSourceUnavailable(m),
        version: m.detectedVersion, method: m.downloadKind, platforms: m.platforms, updated: m.updatedAt,
        checked: checkedDate(m.versionCheckStatus, m.lastVersionCheckAt), compatibility: !!m.compatibility?.trim() })),
      game: game.slug, editions: choices.length, comparison: Boolean(comparison(game, choices)),
      saveLocations: facts.some(f => f.saves.length), compatibilitySetup: facts.some(f => f.setup.length),
      recentSourceCheck: Boolean(checkedDate(li?.versionCheckStatus, li?.lastVersionCheckAt)),
      mods: related.length, modCompatibility: related.filter(m => m.compatibility?.trim()).length,
      modHolds: related.filter(modSourceUnavailable).length,
      missingEditionLinks: related.filter(m => m.editionSlug && !editionForMod(m, game, choices)).length,
    };
  });
  const coverage = Object.fromEntries((["comparison","saveLocations","compatibilitySetup","recentSourceCheck","requirements",
    "multiplayer","mods","modCompatibility","modHolds","missingEditionLinks","version"] as const).map(field => {
    const present = rows.filter(r => r[field]);
    const absent = rows.filter(r => !r[field]);
    return [field, { present: present.length, absent: absent.length,
      checkPresent: present.slice(0,10).map(r => r.game), checkAbsent: absent.slice(0,10).map(r => r.game) }];
  }));
  const redirects = [
    ...editions.flatMap(e => {
      const target = retiredEditionRedirect(e.gameSlug, e.slug) ?? editionPagePath(e.gameSlug,e);
      const from = "/games/" + e.gameSlug + "/editions/" + e.slug;
      return from !== target ? [{ from, target }] : [];
    }),
    ...mods.filter(m => m.canonicalModSlug).map(m => ({ from: "/mods/" + m.slug, target: "/mods/" + m.canonicalModSlug })),
  ];
  const parents = new Set(games.map(g => g.slug));
  const unmatched = {
    mods: mods.filter(m => !parents.has(m.baseGameSlug)).map(m => ({
      slug: m.slug, game: m.baseGameSlug, panel: modOptions(m),
    })),
    editions: editions.filter(e => !parents.has(e.gameSlug)).map(e => ({ slug: e.slug, game: e.gameSlug })),
  };
  console.log(JSON.stringify({ coverage, redirects, unmatched, source: mode.slice(2), generatedAt: new Date().toISOString(),
    summary: { gamePanels: rows.filter(r => r.panel.ready).length,
      editionPanels: rows.flatMap(r => r.editionPages).filter(e => e.panel.ready).length,
      modPanels: rows.flatMap(r => r.modPages).filter(m => m.panel.ready).length,
      editions: rows.flatMap(r => r.editionPages).length, mods: rows.flatMap(r => r.modPages).length,
      games: rows.length, comparisons: rows.filter(r => r.comparison).length,
      gamesWithMods: rows.filter(r => r.mods).length, gamesWithPaths: rows.filter(r => r.saveLocations).length,
      gamesWithSetup: rows.filter(r => r.compatibilitySetup).length }, rows }, null, 2));
}
run().catch(error => {
  console.error(error instanceof mongoose.mongo.MongoError ? "MongoDB audit failed. Check read access." : error.message);
  process.exitCode = 1;
});
