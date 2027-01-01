import { describe, expect, it, vi } from "vitest";
import artwork from "./artwork/links.json";
import {
  adminEditionCounts,
  currentEditionRows,
  deriveVirtualEdition,
  listedEditionsFromStored,
  listEditionsForGames,
  listStoredPublicEditionChips,
  mergeStoredAndSeedEditions,
  parseSeedEditionId,
  toEdition,
} from "./editions";
import { editionToDraft } from "./editionDraft";
import { baseInstalledFrom, baseReleaseSlugs, editionNeedsBase } from "./editionInstalled";
import { editionPagePath, retiredEditionRedirect } from "./editionRedirects";
import { getEditionChips } from "./data/editionChips";
import type { Game } from "@/lib/data/types";
import { games as seedGames } from "@/lib/data/games";
import type { Edition } from "@/lib/editionTypes";

describe("edition version shown to players", () => {
  const source = (kind: string, detectedVersion: string) => ({
    gameSlug: "test-game", slug: "co-op", installMethod: "playbound_installer",
    version: "1.0", detectedVersion,
    installConfig: { playbound_installer: { kind, versionLabel: "v1.1" } },
  });

  it("shows the same release that the latest GitHub installer will download", () => {
    const stored = source("github-zip", "v1.2");
    const edition = toEdition(stored);
    expect(edition.version).toBe("1.2");
    expect(edition.installConfig.playbound_installer?.versionLabel).toBe("v1.2");
    expect(stored.installConfig.playbound_installer.versionLabel).toBe("v1.1");
  });

  it("keeps pinned downloads and unrecognized tags on the configured version", () => {
    expect(toEdition(source("direct-zip", "v1.2")).version).toBe("1.1");
    expect(toEdition(source("github-zip", "unknown")).version).toBe("1.1");
    expect(toEdition({ ...source("manual", ""), installConfig: {} }).version).toBe("1.0");
  });
});

it("drops retired catalog tags when opening a saved edition and keeps its features", () => {
  const edition = toEdition({ gameSlug: "test-game", slug: "coop", features: ["Mod Support", "Community Content"],
    tags: ["Classic", "Free To Play", "Mods", "Community Content"] });
  expect(edition.tags).toEqual(["Classic"]);
  expect(editionToDraft(edition).tags).toEqual(["Classic"]);
  expect(edition.features).toEqual(["Mod Support", "Community Content"]);
});

describe("edition verification in the admin editor", () => {
  const row = { gameSlug: "test-game", slug: "co-op", verificationLevel: "community_verified" };
  it("preserves an unchecked verification box when reopening an edition", () => {
    expect(editionToDraft(toEdition({ ...row, verified: false })).verified).toBe(false);
  });

  it("retains the legacy fallback and keeps deprecated editions unverified", () => {
    expect(toEdition(row).verified).toBe(true);
    expect(toEdition({ ...row, verified: true, verificationLevel: "deprecated" }).verified).toBe(false);
  });
});

describe("admin edition badges", () => {
  const bucket = (gameSlug: string, ...slugs: string[]) => ({
    occupiedSeedSlugs: slugs,
    editions: slugs.map(slug => ({ slug, gameSlug, name: slug } as Edition)),
  });

  it("counts only OpenE2140 with both old database rows or with seed data alone", () => {
    const snapshot = {
      "wipeout-rewrite": bucket("wipeout-rewrite", "web-wasm", "phantom-edition"),
      "earth-2140-trilogy": bucket("earth-2140-trilogy", "official", "opene2140"),
    };
    for (const counts of [adminEditionCounts(snapshot), adminEditionCounts({})]) {
      expect(counts.get("wipeout-rewrite") ?? 0).toBe(0);
      expect(counts.get("earth-2140-trilogy")).toBe(1);
    }
    expect(getEditionChips("wipeout-rewrite")).toEqual([]);
    expect(getEditionChips("earth-2140-trilogy").map(e => e.slug)).toEqual(["opene2140"]);
  });

  it("shows database-only editions without adding a virtual Official", () => {
    const counts = adminEditionCounts({
      "resident-evil": bucket("resident-evil", "shattered", "bio-crisis"),
      "disciples-2-gold": bucket("disciples-2-gold", "gallean"),
    });
    expect(counts.get("resident-evil")).toBe(2);
    expect(counts.get("disciples-2-gold")).toBe(1);
  });

  it("merges seeds, respects deletions and omits retired rows", () => {
    const seeds = adminEditionCounts({}).get("holocure")!;
    expect(seeds).toBeGreaterThan(0);
    expect(adminEditionCounts({ holocure: bucket("holocure", "custom") }).get("holocure")).toBe(seeds + 1);
    expect(adminEditionCounts({ holocure: bucket("holocure", "official") }).get("holocure")).toBe(seeds);
    const deleted = { editions: [], occupiedSeedSlugs: ["official"] };
    expect(adminEditionCounts({ holocure: deleted }).get("holocure") ?? 0).toBe(seeds - 1);
    const retired = adminEditionCounts({ openra: bucket("openra", "opene2140") });
    expect(retired.get("openra")).toBe(adminEditionCounts({}).get("openra"));
  });
});

describe("duplicate base launch options", () => {
  function withOldRow(slug: string, duplicate: string) {
    const game = seedGames.find(g => g.slug === slug)!;
    const old = toEdition({ gameSlug: slug, slug: duplicate, name: "Old listing" });
    const stored = mergeStoredAndSeedEditions(slug, [old], new Set([duplicate]));
    return listedEditionsFromStored(game, stored, { includeHidden: true });
  }

  it("opens wipEout from the game while keeping Tomb Raider's separate browser build", () => {
    expect(withOldRow("wipeout-rewrite", "web-wasm")).toMatchObject([{
      virtual: true, installMethod: "browser",
      installConfig: { browser: { playUrl: "https://phoboslab.org/wipegame/" } },
    }]);
    expect(retiredEditionRedirect("wipeout-rewrite", "web-wasm")).toBe("/games/wipeout-rewrite");
    expect(retiredEditionRedirect("tomb-raider-123", "web-wasm")).toBeNull();
    expect(mergeStoredAndSeedEditions("tomb-raider-123", [], new Set()).some(e => e.slug === "web-wasm")).toBe(true);
  });

  it("keeps Earth's GOG purchase, installed base identity and default modern engine", () => {
    const slug = "earth-2140-trilogy";
    const rows = withOldRow(slug, "official");
    const base = rows.find(e => e.slug === "official")!;
    const modern = rows.find(e => e.slug === "opene2140")!;
    expect(rows).toHaveLength(2);
    expect(base).toMatchObject({
      virtual: true, isDefault: false, installMethod: "external_installer",
      installConfig: { external_installer: { url: "https://www.gog.com/en/game/earth_2140_trilogy" } },
    });
    expect(editionPagePath(slug, base)).toBe("/games/earth-2140-trilogy");
    expect(retiredEditionRedirect(slug, "official")).toBe(editionPagePath(slug, base));
    expect(baseInstalledFrom({ editionSlug: "official" }, baseReleaseSlugs(rows))).toBe(true);
    expect(modern).toMatchObject({ isDefault: true, installMethod: "playbound_installer" });
    expect(editionNeedsBase(modern)).toBe(true);
    expect(editionPagePath(slug, modern)).toBe("/games/earth-2140-trilogy/editions/opene2140");
  });
});

describe("seed edition deletion", () => {
  it("parses the synthetic id used by the admin edit and delete routes", () => {
    expect(parseSeedEditionId("seed:holocure:official")).toEqual({
      gameSlug: "holocure",
      slug: "official",
    });
  });

  it("does not merge a seed back in when a deletion tombstone owns its slug", () => {
    const visible = mergeStoredAndSeedEditions(
      "holocure",
      [],
      new Set(["official"])
    );

    expect(visible.some((edition) => edition.slug === "official")).toBe(false);
  });

  it("still returns the seed when no stored row or tombstone owns its slug", () => {
    const visible = mergeStoredAndSeedEditions("holocure", [], new Set());
    expect(visible.some((edition) => edition.slug === "official")).toBe(true);
  });

  it("strips misparented OpenE2140 from openra edition lists", () => {
    const visible = mergeStoredAndSeedEditions(
      "openra",
      [
        {
          id: "bad",
          gameSlug: "openra",
          slug: "opene2140",
          name: "OpenE2140",
          status: "active",
          visibility: "public",
        } as never,
      ],
      new Set()
    );
    expect(visible.some((edition) => edition.slug === "opene2140")).toBe(false);
    expect(visible.some((edition) => edition.slug === "official")).toBe(true);
  });
});

describe("compact public edition chips", () => {
  it("matches the full edition listing across the seed catalog", async () => {
    const previousUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    try {
      const byGame = await listEditionsForGames(seedGames);
      const compact = await listStoredPublicEditionChips(seedGames.map((game) => game.slug));
      const expected = new Map<string, Array<[string, string]>>();
      for (const game of seedGames) {
        const real = (byGame.get(game.slug) ?? []).filter(
          (edition) => !edition.id.startsWith("virtual:") && edition.slug !== "official" &&
            !(edition.slug === "default" && edition.type === "official") &&
            edition.visibility === "public" && edition.status !== "archived"
        );
        if (real.length === 0) continue;
        if (real.length === 1 &&
            (real[0].slug === "official" || real[0].slug === "default") &&
            real[0].type === "official") continue;
        expected.set(game.slug, real.map((edition) => [edition.slug, edition.name]));
      }
      expect([...compact]).toEqual([...expected]);
    } finally {
      if (previousUri === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = previousUri;
    }
  });
});

describe("listedEditionsFromStored", () => {
  const game = { slug: "holocure", title: "HoloCure", tagline: "" } as Game;

  it("synthesizes a virtual official edition when nothing is stored", () => {
    const listed = listedEditionsFromStored(game, []);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.slug).toBe("official");
    expect(listed[0]?.virtual).toBe(true);
  });

  it("keeps the required Steam runtime on GoldenEye's generated installer", () => {
    const edition = deriveVirtualEdition({ slug: "goldeneye-source", title: "GoldenEye: Source" } as Game);
    expect(edition.installConfig.playbound_installer?.steamPrerequisites).toEqual([
      { appId: "218", name: "Source SDK Base 2007" },
    ]);
  });

  it("uses detected tags only on rolling GitHub packages and forgets removed launch settings", () => {
    const current = { enabled: true, kind: "github-zip" as const, versionLabel: "1.0", detectedVersion: "v2.1" };
    const installer = (launcherInstall: Game["launcherInstall"]) =>
      deriveVirtualEdition({ ...game, launcherInstall }).installConfig.playbound_installer;
    expect(installer({ ...current, launchArgs: ["+map", "intro"] })).toMatchObject({
      versionLabel: "v2.1", launchArgs: ["+map", "intro"],
    });
    expect(installer(current)?.launchArgs).toBeUndefined();
    expect(installer({ ...current, detectedVersion: "unknown" })?.versionLabel).toBe("1.0");
    expect(installer({ ...current, kind: "direct-zip" })?.versionLabel).toBe("1.0");
  });

  it("passes add-ons, including OS restrictions, through the generated official installer", () => {
    const addons = [{
      id: "online", name: "Online client", required: true, platforms: ["win32" as const],
      fileName: "online.zip", url: "https://example.com/online.zip", dest: "online", extract: true,
    }];
    const launcherInstall = { enabled: true, kind: "direct-zip" as const, url: "https://example.com/local.zip", addons };
    const official = deriveVirtualEdition({ ...game, launcherInstall });
    expect(official.installConfig.playbound_installer?.addons).toEqual(addons);
    expect(deriveVirtualEdition(game).installConfig.playbound_installer?.addons).toBeUndefined();
  });
});

describe("the base game beside its editions", () => {
  /*
   * Alien Swarm's real shape: a Steam game (app 630) with one community
   * edition, Reactive Drop, which is a different Steam app (563560). Adding
   * that edition used to hide the base game, because a game with any stored
   * edition listed only stored editions.
   */
  const alienSwarm = {
    slug: "alien-swarm",
    title: "Alien Swarm",
    platforms: ["Windows"],
    launcherInstall: { enabled: true, kind: "external", url: "steam://install/630" },
  } as unknown as Game;

  const reactiveDrop = {
    id: "rd",
    gameSlug: "alien-swarm",
    slug: "alien-swarm-reactive-drop",
    name: "Alien Swarm: Reactive Drop",
    type: "community",
    status: "active",
    visibility: "public",
    isDefault: true,
    sortOrder: 10,
    branding: {},
    links: {},
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "steam://install/563560" } },
    features: [],
    tags: [],
  } as unknown as Edition;

  it("only replaces reviewed gallery URLs still in their original slots", () => {
    const row = artwork["dune-legacy/dunecity"];
    const game = { ...alienSwarm, slug: "dune-legacy", status: "published" } as Game;
    const original = row.screenshotRepairs.map(r => r.original);
    const fixed = row.screenshotRepairs.map(r => r.url);
    const project = (screenshots: string[], id = row.editionId) => {
      const edition = { ...reactiveDrop, gameSlug: game.slug, slug: "dunecity", id,
        name: row.title, branding: { heroImage: row.wide.url, screenshots } };
      return listedEditionsFromStored(game, [edition]).find(item => item.id === id)?.branding.screenshots;
    };
    expect(project(original)).toEqual(fixed);
    expect(original).toEqual(row.screenshotRepairs.map(r => r.original));
    expect(project([original[1], original[0], "/new.webp"])).toEqual([original[1], original[0], "/new.webp"]);
    expect(project([original[0], "/new.webp"])).toEqual([fixed[0], "/new.webp"]);
    expect(project([original[0], fixed[0]])).toEqual([original[0], fixed[0]]);
    expect(project([])).toEqual([]);
    expect(project(original, "another")).toEqual(original);
  });

  it("repairs only the exact missing edition cover in public listings and preserves stored branding", () => {
    const { coverRepair, editionId, title } = artwork["mechwarrior-2-mercenaries/openmercs"];
    const game = { ...alienSwarm, slug: "mechwarrior-2-mercenaries", status: "published" } as Game;
    const edition = { ...reactiveDrop, id: editionId, gameSlug: game.slug, slug: "openmercs", name: title,
      branding: { heroImage: coverRepair.original, screenshots: ["/shot.jpg"] } };
    const cover = (row: Edition) => listedEditionsFromStored(game, [row], { includeHidden: true })
      .find(item => item.slug === row.slug)?.branding;
    vi.stubEnv("PLAYBOUND_WIDE_ART", "1");
    try {
      expect(cover(edition)).toEqual({ heroImage: coverRepair.url, screenshots: ["/shot.jpg"] });
      expect(edition.branding.heroImage).toBe(coverRepair.original);
      for (const heroImage of [coverRepair.original + "?v=2", coverRepair.original.replace("openmercs.com", "example.org"), "/new.webp"]) {
        expect(cover({ ...edition, branding: { heroImage } })?.heroImage).toBe(heroImage);
      }
      expect(cover({ ...edition, id: "another" })).toEqual(edition.branding);
      expect(cover({ ...edition, visibility: "hidden" })).toEqual(edition.branding);
      vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
      expect(cover(edition)).toEqual(edition.branding);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("lists the base game plus the one edition, without storing a row for it", () => {
    const listed = listedEditionsFromStored(alienSwarm, [reactiveDrop]);

    // Both are listed. Order follows the codebase convention that the
    // default edition leads, so Reactive Drop is first here.
    expect(listed.map((e) => e.slug).sort()).toEqual([
      "alien-swarm-reactive-drop",
      "official",
    ]);
    const base = listed.find((e) => e.slug === "official")!;
    expect(base).toBeDefined();
    // The base game is synthesized, never persisted — no extra edition to curate.
    expect(base.virtual).toBe(true);
    // And it carries the game's own store hand-off, not its marketing site.
    expect(base.installMethod).toBe("external_installer");
    expect(base.installConfig.external_installer?.url).toBe("steam://install/630");
  });

  it("leaves the stored default alone", () => {
    const listed = listedEditionsFromStored(alienSwarm, [reactiveDrop]);
    const defaults = listed.filter((e) => e.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].slug).toBe("alien-swarm-reactive-drop");
  });

  it("does not invent a base game for a game that only plays via its edition", () => {
    // No recipe, not browser playable, no steam app: nothing to install alone.
    const modOnly = { slug: "some-mod-only-game", title: "X", platforms: [] } as unknown as Game;
    const listed = listedEditionsFromStored(modOnly, [
      { ...reactiveDrop, gameSlug: "some-mod-only-game", slug: "community" } as Edition,
    ]);
    expect(listed.map((e) => e.slug)).toEqual(["community"]);
  });

  it("still adds the base game when the only official row is another store's release", () => {
    const epic = { ...reactiveDrop, slug: "epic", type: "official", isDefault: false } as Edition;
    const listed = listedEditionsFromStored(alienSwarm, [epic]);
    expect(listed.map((e) => e.slug)).toContain("official");
    expect(listed.find((e) => e.isDefault)?.slug).toBe("official");
  });

  it("does not duplicate a base game that is already stored as an official edition", () => {
    const official = {
      ...reactiveDrop,
      slug: "official",
      type: "official",
      name: "Alien Swarm",
    } as Edition;
    const listed = listedEditionsFromStored(alienSwarm, [official, reactiveDrop]);
    expect(listed.filter((e) => e.slug === "official")).toHaveLength(1);
  });
});

it("distinguishes Enhanced from the classic Quake II edition without changing its identity", () => {
  const game = { ...seedGames[0], slug: "quake-ii-enhanced" };
  expect(deriveVirtualEdition(game)).toMatchObject({ name: "Quake II Enhanced (2023)", slug: "official", isDefault: true });
  expect(deriveVirtualEdition({...game,slug:"other"}).name).toBe("Official");
});

it("matches per-game retirement rules without discarding active unlisted editions", () => {
  const gameSlug = "privateer-gemini-gold";
  const current = {gameSlug, slug: "openprivateer", visibility: "public"} as Edition;
  const retired = {...current, slug: "gemini-gold-unix"};
  const other = {...retired, gameSlug: "other", visibility: "unlisted"} as Edition;
  expect(currentEditionRows([retired, current, other])).toEqual([current, other]);
  expect(currentEditionRows([retired, current])).toEqual(
    mergeStoredAndSeedEditions(gameSlug, [retired, current], new Set())
  );
});
