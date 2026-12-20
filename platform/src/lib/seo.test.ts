import { fitTitle, htmlLength } from "@/lib/seo";
import { describe, it, expect } from "vitest";
import {
  gameTitle,
  gameDescription,
  editionTitle,
  editionTitleOptions,
  editionDescription,
  buildOgImageUrl,
  pageMetadata,
} from "./seo";
import type { Game } from "./data/types";
import type { Edition } from "./editionTypes";

function createMockGame(overrides: Partial<Game> = {}): Game {
  return {
    slug: "mock-game",
    title: "Mock Game",
    tagline: "An exciting adventure in open worlds.",
    description: "Full description of Mock Game.",
    developerSlug: "mock-dev",
    genres: ["RPG"],
    tags: ["adventure", "co-op"],
    license: "Open Source (GPL-3.0)",
    releaseYear: 2023,
    sizeMB: 500,
    platforms: ["Windows", "Linux"],
    features: ["Multiplayer"],
    launchMethods: ["install"],
    browserPlayable: false,
    steamDeck: true,
    website: "https://example.com",
    gameOfWeek: false,
    hiddenGem: false,
    art: { from: "#111", to: "#222", icon: "Gamepad2" },
    systemRequirements: { min: "8GB RAM", recommended: "16GB RAM" },
    qualityBar: {
      genuinelyFree: true,
      finished: true,
      activelyMaintained: true,
      standsAlone: true,
      highQuality: true,
      verdict: "Passes PlayBound Bar",
      lastVerified: "2024-01-01",
    },
    ...overrides,
  };
}

function createMockEdition(overrides: Partial<Edition> = {}): Edition {
  return {
    id: "edition-1",
    gameSlug: "mock-game",
    slug: "community-edition",
    name: "Community Edition",
    shortDescription: "A custom community edition with enhanced balance and multiplayer.",
    description: "Detailed description of the community edition.",
    type: "community",
    status: "active",
    visibility: "public",
    sortOrder: 1,
    isDefault: false,
    branding: {},
    links: {},
    installMethod: "playbound_installer",
    installConfig: {},
    features: ["Custom Quests", "HD Textures"],
    tags: ["multiplayer"],
    aliases: [],
    languages: ["en"],
    patchNotes: [],
    faq: [],
    verified: true,
    verificationLevel: "playbound_verified",
    virtual: false,
    ...overrides,
  };
}

describe("Game SEO", () => {
  it("uses supplied game cover art for social previews", () => {
    const image = "https://images.example.test/regular-human-basketball.jpg";
    const metadata = pageMetadata({
      title: "Regular Human Basketball",
      description: "Robots play basketball.",
      path: "/games/regular-human-basketball",
      images: [image],
    });
    expect(metadata.openGraph?.images).toEqual([{ url: image, alt: "Regular Human Basketball" }]);
    expect(metadata.twitter?.images).toEqual([{ url: image, alt: "Regular Human Basketball" }]);
  });
  it("generates free titles and descriptions for free FOSS games", () => {
    const game = createMockGame({
      title: "Veloren",
      genres: ["RPG"],
      access: { priceType: "FREE", regularPriceCents: null, currentPriceCents: null, qualifyingPriceCents: null, currency: "USD", purchaseRequired: false },
    });

    const title = gameTitle(game);
    const desc = gameDescription(game);

    expect(title).toBe("Veloren — Free RPG");
    expect(desc).toContain("Veloren is a free RPG game for Windows, Linux.");
    expect(desc).toContain("Free forever, no pay-to-win");
  });

  it("omits 'free' claims for paid games", () => {
    const game = createMockGame({
      title: "The Elder Scrolls III: Morrowind",
      genres: ["RPG"],
      license: "Proprietary",
      access: { priceType: "PAID", regularPriceCents: 1499, currentPriceCents: 1499, qualifyingPriceCents: 1499, currency: "USD", purchaseRequired: true },
      qualityBar: undefined,
    });

    const title = gameTitle(game);
    const desc = gameDescription(game);

    expect(title).toBe("The Elder Scrolls III: Morrowind — RPG");
    expect(title).not.toContain("Free");
    expect(desc).toContain("The Elder Scrolls III: Morrowind is a RPG game for Windows, Linux.");
    expect(desc).not.toContain("free");
    expect(desc).not.toContain("Free");
  });

  it("handles games requiring paid base game assets", () => {
    const game = createMockGame({
      title: "DevilutionX",
      genres: ["Action"],
      access: { priceType: "PAID_BASE_GAME_REQUIRED", regularPriceCents: null, currentPriceCents: null, qualifyingPriceCents: null, currency: "USD", purchaseRequired: true, requiresBaseGameAssets: true },
    });

    const title = gameTitle(game);
    const desc = gameDescription(game);

    expect(title).toBe("DevilutionX — Action Engine");
    expect(desc).toContain("Requires original base game assets");
    expect(desc).not.toContain("Free forever");
  });
});

describe("Edition SEO", () => {
  it("formats edition titles avoiding game name duplication when already included", () => {
    const game = createMockGame({ title: "World of Warcraft", aliases: ["WoW"] });
    const edition = createMockEdition({ name: "Turtle WoW", type: "community" });

    expect(editionTitle(edition, game)).toBe("Turtle WoW — Community");
  });

  it("formats edition titles including game name when distinct", () => {
    const game = createMockGame({ title: "Morrowind" });
    const edition = createMockEdition({ name: "OpenMW", type: "remaster" });

    expect(editionTitle(edition, game)).toBe("OpenMW — Morrowind Remaster");
  });

  it("builds edition description with requirements and features", () => {
    const game = createMockGame({
      title: "Morrowind",
      access: { priceType: "PAID", regularPriceCents: 1499, currentPriceCents: 1499, qualifyingPriceCents: 1499, currency: "USD", purchaseRequired: true },
    });
    const edition = createMockEdition({
      name: "OpenMW",
      type: "remaster",
      shortDescription: "OpenMW is a modern open-source engine recreation of Morrowind.",
      features: ["Widescreen Support", "Modern Physics"],
      installMethod: "playbound_installer",
    });

    const desc = editionDescription(edition, game);

    expect(desc).toContain("OpenMW is a modern open-source engine recreation of Morrowind.");
    expect(desc).toContain("Requires Morrowind installation or game files.");
    expect(desc).toContain("Features Widescreen Support, Modern Physics.");
    expect(desc.length).toBeLessThanOrEqual(158);
  });

  it("fills in launcher install action when edition short description is brief", () => {
    const game = createMockGame({ title: "Morrowind" });
    const edition = createMockEdition({
      name: "OpenMW",
      type: "remaster",
      shortDescription: "OpenMW engine recreation.",
      features: [],
      installMethod: "playbound_installer",
    });

    const desc = editionDescription(edition, game);
    expect(desc).toContain("Install in one click with the PlayBound launcher.");
  });
});

describe("OpenGraph Image & Metadata Generation", () => {
  it("buildOgImageUrl generates safe query parameters for any page", () => {
    const url = buildOgImageUrl({
      title: "Custom Page Title",
      description: "A detailed description of the page.",
      path: "/custom-route",
      badge: "Community Guide",
      tags: ["Guide", "PC"],
    });

    expect(url).toContain("/api/og?");
    expect(url).toContain("title=Custom+Page+Title");
    expect(url).toContain("badge=Community+Guide");
    expect(url).toContain("tags=Guide%2CPC");
    expect(url).toContain("path=%2Fcustom-route");
  });

  it("pageMetadata generates absolute custom OpenGraph preview image for pages without explicit images", () => {
    const meta = pageMetadata({
      title: "PlayBound Standards",
      description: "Our quality bar and standards for games.",
      path: "/standards",
    });

    const ogImages = meta.openGraph?.images as { url: string; alt: string }[];
    expect(ogImages).toBeDefined();
    expect(ogImages.length).toBe(1);
    expect(ogImages[0].url).toMatch(/^https:\/\/playbound\.club\/api\/og\?/);
    expect(ogImages[0].url).toContain("title=PlayBound+Standards");
  });

  it("pageMetadata turns relative custom images into absolute URLs", () => {
    const meta = pageMetadata({
      title: "Deals",
      description: "PC game deals and giveaways.",
      path: "/deals",
      images: ["/deals/opengraph-image"],
    });

    const ogImages = meta.openGraph?.images as { url: string; alt: string }[];
    expect(ogImages).toBeDefined();
    expect(ogImages[0].url).toBe("https://playbound.club/deals/opengraph-image");
  });
});


describe("fitTitle / htmlLength (crawler-measured lengths)", () => {
  const brand = " · PlayBound";
  const total = (t: { text: string; absolute: boolean }) =>
    htmlLength(t.text) + (t.absolute ? 0 : htmlLength(brand));

  it("counts an apostrophe as the 6 characters it is served as", () => {
    expect(htmlLength("Asheron's")).toBe(14);
    expect(htmlLength("A & B")).toBe(9);
  });

  it("falls back through candidates until the branded title fits", () => {
    const t = fitTitle([
      "Asheron's Call vs EverQuest — Which Should You Play?",
      "Asheron's Call vs EverQuest: Which to Play?",
      "Asheron's Call vs EverQuest",
    ]);
    expect(t.text).toBe("Asheron's Call vs EverQuest: Which to Play?");
    expect(total(t)).toBeLessThanOrEqual(60);
  });

  it("drops the brand when even the bare title is too long to carry it", () => {
    const t = fitTitle("Star Wars: The Old Republic vs Knights of the Old Republic");
    expect(t.absolute).toBe(true);
    expect(total(t)).toBeLessThanOrEqual(60);
  });

  it("cuts a title that cannot fit at all at a word boundary", () => {
    const t = fitTitle("An Extremely Long Title That Goes On And On Well Past Any Reasonable Limit For A Search Result");
    expect(htmlLength(t.text)).toBeLessThanOrEqual(60);
    expect(t.text.endsWith(" ")).toBe(false);
  });

  it("pads a title too short to rank", () => {
    const t = fitTitle("Hidden Gems");
    expect(t.text).toBe("Hidden Gems — Free PC Games");
    expect(total(t)).toBeGreaterThanOrEqual(30);
    expect(total(t)).toBeLessThanOrEqual(60);
  });

  it("keeps descriptions under 160 even when apostrophes inflate them", () => {
    const m = pageMetadata({
      title: "X",
      description: "It's ".repeat(60),
      path: "/x",
    });
    expect(htmlLength(String(m.description))).toBeLessThanOrEqual(158);
  });
});

describe("tidyCut", () => {
  it("drops dangling separators, connectives and open brackets", async () => {
    const { tidyCut } = await import("./seo");
    expect(tidyCut("Heroes of Might and Magic III: Horn of the Abyss (HotA) —")).toBe(
      "Heroes of Might and Magic III: Horn of the Abyss (HotA)"
    );
    expect(tidyCut("Heroes III HD+ — PlayBound Edition — Heroes of Might and")).toBe(
      "Heroes III HD+ — PlayBound Edition — Heroes of Might"
    );
    expect(tidyCut("Heroes of Might and Magic III: In the Wake of Gods (WoG /")).toBe(
      "Heroes of Might and Magic III: In the Wake of Gods"
    );
    expect(tidyCut("Plain title")).toBe("Plain title");
  });
});

describe("edition identity in search titles", () => {
  it("does not collapse two games with the same browser edition label", () => {
    const edition = createMockEdition({ name: "Web Browser Edition (Default)", type: "official" });
    const pix = fitTitle(editionTitleOptions(edition, createMockGame({ title: "PixReveal" })));
    const buddies = fitTitle(editionTitleOptions(edition, createMockGame({ title: "GameBuddies.io" })));
    expect(pix.text).toContain("PixReveal");
    expect(buddies.text).toContain("GameBuddies.io");
    expect(pix.text).not.toBe(buddies.text);
  });
});
