import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The game page is the page worth ranking, so its body has to carry the
 * content.
 *
 * Only the active tab renders server-side — `{tab === "reviews" && …}` —
 * and every ?tab= variant canonicalises to the hub. So anything living only
 * behind a tab is in the HTML of a URL that tells Google to look elsewhere,
 * and absent from the URL it points at.
 */

const PAGE = readFileSync(
  path.join(process.cwd(), "src", "app", "games", "[slug]", "page.tsx"),
  "utf8"
);

/** The body of OverviewTab, brace-matched from its declaration. */
function overviewTab(): string {
  const start = PAGE.indexOf("async function OverviewTab(");
  expect(start, "OverviewTab not found — the game page has been restructured").toBeGreaterThan(-1);
  let i = PAGE.indexOf("{", PAGE.indexOf(")", start));
  let depth = 0;
  for (; i < PAGE.length; i += 1) {
    if (PAGE[i] === "{") depth += 1;
    else if (PAGE[i] === "}") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return PAGE.slice(start, i + 1);
}

describe("the hero is the only gallery (Ryan, Dec 23 2026)", () => {
  const EDITION_PAGE = readFileSync(
    path.join(process.cwd(), "src", "app", "games", "[slug]", "editions", "[editionSlug]", "page.tsx"),
    "utf8"
  );

  it.each([["game", PAGE], ["edition", EDITION_PAGE]])("keeps the %s story and tools in independent columns", (_, page) => {
    const main = page.indexOf('className="game-main"');
    const side = page.indexOf('className="game-side"', main);
    const related = page.indexOf('className="game-depth ', side);
    expect(main).toBeGreaterThan(-1);
    expect(side).toBeGreaterThan(main);
    expect(related).toBeGreaterThan(side);
    const story = page.slice(main, side);
    const tools = page.slice(side, related);
    for (const name of ["OverviewDescription", "ModsTab", "ReviewedAnswers", "GameQuestions"]) expect(story).toContain("<" + name);
    for (const name of ["GameCircle", "CompletionTimes", "SystemRequirements", "GameSaves", "GameSoundtrack"]) {
      expect(tools).toContain("<" + name);
      expect(story).not.toContain("<" + name);
    }
    expect(page === PAGE ? story : tools).toContain("<GameEnhancementsSection");
  });

  it("game and edition pages have no Media tab, and the overview shows the reel", () => {
    for (const page of [PAGE, EDITION_PAGE]) {
      expect(page).not.toMatch(/"media"/);
      expect(page).not.toContain("MediaTab");
      expect(page).toContain("<GameHeroMedia");
      // An unknown ?tab= value, such as an old ?tab=media link, opens the overview.
      expect(page).toMatch(/tabs\.includes\(rawTab as Tab\)[\s\S]{0,60}"overview"/);
    }
    expect(overviewTab()).toContain("{media}");
  });

  it("never counts or lists the base game as an edition", () => {
    expect(PAGE).toContain("editions.filter(isAlternateEdition).length");
    expect(EDITION_PAGE).toContain("siblings.filter(isAlternateEdition)");
  });

  it("the subnav order is Overview, Editions, Mods, Controls, Install, Reviews, Achievements, then the rest", () => {
    const list = PAGE.slice(PAGE.indexOf("const GAME_NAV_ORDER = ["), PAGE.indexOf("] as const;", PAGE.indexOf("const GAME_NAV_ORDER")));
    const keys = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(keys.slice(0, 7)).toEqual([
      "overview",
      "editions",
      "mods",
      "controls",
      "install",
      "reviews",
      "achievements",
    ]);
    expect(keys).toEqual(expect.arrayContaining(["servers", "guides", "news", "discussion"]));
    // One row, rendered from the list: no tab is hand-placed outside it.
    expect([...PAGE.matchAll(/data-tab="/g)]).toHaveLength(0);
    expect(PAGE).toContain("GAME_NAV_ORDER.filter((key) =>");
  });

  it("the Editions tab only appears for games that have a real choice of edition", () => {
    expect(PAGE).toMatch(/case "editions":[\s\S]{0,200}return choosable;/);
    expect(PAGE).toMatch(/\{tab === "editions" && \(/);
  });

  it("only the active tab renders, which is why the above matters", () => {
    /*
     * If this ever became "render every tab and hide with CSS", the hub would
     * already contain everything and the promoted routes would become real
     * duplicates of it.
     */
    for (const tab of ["achievements", "reviews", "discussion"]) {
      expect(PAGE, `${tab} is no longer conditionally rendered`).toMatch(
        new RegExp(`\\{tab === "${tab}" &&`)
      );
    }
  });
});

describe("what sits beside the story (Ryan, Dec 23 2026)", () => {
  it("keeps benefits and player fit in the story and groups the lobby with actions", () => {
    const tab = overviewTab();
    const order = ["<GameEnhancementsSection", 'id="player-fit"', "<GameEditionsBlock", "<ModsTab", "<OverviewDescription", "{summary}", "<GameCircle", "<GameMultiplayerSection", "<GameCommerceSection"]
      .map((marker) => tab.indexOf(marker));
    expect(tab).not.toContain("<GameCommunityAside");
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("keeps features with the game actions and only one multiplayer card", () => {
    expect(PAGE.slice(PAGE.indexOf("const summary ="), PAGE.indexOf("<TelemetryOnce"))).toContain('aria-label="Game features"');
    expect(PAGE).not.toMatch(/GameActivityAside|GameLiveProvider|PlayTogetherPanel|About the game/);
    expect(overviewTab()).toContain("text={game.longDescription || game.description}");
    expect(overviewTab()).not.toContain("whyWePickedIt");
  });

  it("still accepts a play invite, without a friends box", () => {
    expect(overviewTab()).toContain("<AcceptPlayInviteEffect gameSlug={game.slug} />");
    expect(PAGE).not.toContain("GameFriendsWidget");
  });
});

describe("controls on the game page", () => {
  it("the controls reference only renders in the Controls tab", () => {
    expect(overviewTab()).not.toMatch(/<section id="controls"/);
    expect(overviewTab()).not.toMatch(/<GameControlsContent/);
    expect(PAGE).toContain('{tab === "controls" && (');
    expect(PAGE).toContain('<GameControlsContent game={game} />');
  });

  it("the section is an h2 with h3 sub-sections, so the page keeps one h1", () => {
    const full = readFileSync(
      path.join(process.cwd(), "src", "app", "games", "[slug]", "GameControlsContent.tsx"),
      "utf8"
    );
    const code = full.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/<h1/);
    expect(code).toMatch(/<h2[^>]*>\{game\.title\} controls<\/h2>/);
  });

  it("uses the full column width rather than a centred narrow box", () => {
    const full = readFileSync(
      path.join(process.cwd(), "src", "app", "games", "[slug]", "GameControlsContent.tsx"),
      "utf8"
    );
    expect(full).not.toMatch(/max-w-4xl/);
  });

  it("the legacy controls route delegates eligibility and preserves the hub tab", () => {
    expect(PAGE).not.toContain('if (rawTab === "controls") permanentRedirect');
    const route = readFileSync(
      path.join(process.cwd(), "src", "app", "games", "[slug]", "controls", "page.tsx"),
      "utf8"
    );
    expect(route).toContain('kind="controls"');
    const guide = readFileSync(path.join(process.cwd(), "src/app/games/[slug]/CatalogGuide.tsx"), "utf8");
    expect(guide).toContain("const url = guideHref(game, kind)");
    expect(guide).toContain("if (!guidePublished(game, kind) || slug !== game.slug) permanentRedirect(url)");
  });

  it("only games with documented controls get the section", () => {
    expect(PAGE).toContain('hasControls(game.controls) ? (');
  });
});

describe("controls sits straight before Install", () => {
  it("is listed right before install, and servers comes after achievements", () => {
    const list = PAGE.slice(PAGE.indexOf("const GAME_NAV_ORDER = ["), PAGE.indexOf("] as const;", PAGE.indexOf("const GAME_NAV_ORDER")));
    expect(list.indexOf('"controls"')).toBeLessThan(list.indexOf('"install"'));
    expect(list.indexOf('"servers"')).toBeGreaterThan(list.indexOf('"achievements"'));
  });
});
