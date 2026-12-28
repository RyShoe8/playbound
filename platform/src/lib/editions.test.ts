import { describe, expect, it } from "vitest";
import {
  adminEditionCounts,
  deriveVirtualEdition,
  listedEditionsFromStored,
  listEditionsForGames,
  listStoredPublicEditionChips,
  mergeStoredAndSeedEditions,
  parseSeedEditionId,
  toEdition,
} from "./editions";
import { editionToDraft } from "./editionDraft";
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
