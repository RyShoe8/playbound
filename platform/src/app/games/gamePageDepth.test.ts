import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The game page is the page worth ranking, so its body has to carry the
 * content.
 *
 * Only the active tab renders server-side — `{tab === "media" && <MediaTab/>}`
 * — and every ?tab= variant canonicalises to the hub. So anything living only
 * behind a tab is in the HTML of a URL that tells Google to look elsewhere,
 * and absent from the URL it points at. Media was in exactly that position:
 * screenshots and trailers that rank on the strength of their host page,
 * hosted nowhere that counted.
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

describe("media lives in its own tab, second after Overview", () => {
  it("the overview does not embed the gallery again", () => {
    /*
     * The gallery used to be repeated at the bottom of the overview as well as
     * behind the Media tab. The hero reel already carries the media on the
     * overview, so the duplicate block is gone.
     */
    expect(overviewTab()).not.toMatch(/<MediaTab game=\{game\} \/>/);
  });

  it("the subnav order is Overview, Editions, Mods, Media, Controls, Install, Reviews, Achievements, then the rest", () => {
    const list = PAGE.slice(PAGE.indexOf("const GAME_NAV_ORDER = ["), PAGE.indexOf("] as const;", PAGE.indexOf("const GAME_NAV_ORDER")));
    const keys = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(keys.slice(0, 8)).toEqual([
      "overview",
      "editions",
      "mods",
      "media",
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

  it("the tab is gated on there being media, so it never opens onto nothing", () => {
    expect(PAGE).toMatch(/case "media":\s*return hasMedia\(game\);/);
    expect(PAGE).toMatch(/function hasMedia\(game: Game\): boolean/);
  });

  it("hasMedia counts both screenshots and videos", () => {
    const fn = PAGE.slice(PAGE.indexOf("function hasMedia("), PAGE.indexOf("function MediaTab("));
    expect(fn).toContain("game.screenshots");
    expect(fn).toContain("game.videos");
  });

  it("the media tab still exists for people who want only the gallery", () => {
    // Removing it would break every existing ?tab=media link.
    expect(PAGE).toMatch(/\{tab === "media" && <MediaTab game=\{game\} \/>\}/);
  });

  it("only the active tab renders, which is why the above matters", () => {
    /*
     * If this ever became "render every tab and hide with CSS", the hub would
     * already contain everything and the promoted routes would become real
     * duplicates of it.
     */
    for (const tab of ["media", "reviews", "discussion"]) {
      expect(PAGE, `${tab} is no longer conditionally rendered`).toMatch(
        new RegExp(`\\{tab === "${tab}" &&`)
      );
    }
  });
});

describe("what sits beside the story (Ryan, Dec 23 2026)", () => {
  it("runs buy card, launcher benefits, multiplayer activity, then store offers above Community", () => {
    const tab = overviewTab();
    const order = ["{summary}", "<GameEnhancementsSection", "<GameMultiplayerSection", 'id="player-fit"', "<GameCommerceSection", "<GameCommunityAside"]
      .map((marker) => tab.indexOf(marker));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("keeps features by the hero actions and only one multiplayer card", () => {
    expect(PAGE.slice(PAGE.indexOf("const summary ="), PAGE.indexOf("<TelemetryOnce"))).toContain('aria-label="Game features"');
    expect(PAGE).not.toMatch(/GameActivityAside|GameLiveProvider|PlayTogetherPanel|About the game/);
    expect(overviewTab()).toContain("text={game.longDescription}");
    expect(overviewTab()).not.toContain("|| game.description");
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
