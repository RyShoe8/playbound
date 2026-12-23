import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { GameEnhancementChips, GameEnhancementsSection } from "./GameEnhancements";

vi.mock("@/lib/controlProfiles/service", () => ({ activatableControlProfileCoverage: async () => ({}) }));
vi.mock("@/lib/integrations/registries", () => ({ codeRegistries: {} }));

const recipe = { kind: "direct-zip", url: "https://games.test/game.zip" } as const;
const gameFields: Partial<Game> = {
  slug: "pulse-fixture", title: "Fixture", platforms: ["Windows"], launchMethods: ["install"],
  launcherInstall: { ...recipe, enabled: true }, tags: ["Arcade"], features: ["Singleplayer"],
};
const game = gameFields as Game;
const editionFields: Partial<Edition> = {
  slug: "classic", gameSlug: game.slug, name: "Classic", status: "active",
  installMethod: "playbound_installer", installConfig: { playbound_installer: recipe },
};
const edition = editionFields as Edition;

it("links to Pulse inside both enhancement sections and keeps the hero link on the page", async () => {
  for (const props of [{ game }, { game, edition }]) {
    const section = renderToStaticMarkup(await GameEnhancementsSection(props));
    expect(section).toContain("PlayBound Pulse");
    expect(section).toContain('href="/pulse"');
    const chips = renderToStaticMarkup(await GameEnhancementChips(props));
    expect(chips).toContain("PlayBound Pulse");
    expect(chips).toContain('href="#playbound-enhancements"');
  }
});

it("omits the link when the selected edition cannot run on the desktop", async () => {
  const section = await GameEnhancementsSection({ game, edition: { ...edition, platforms: ["Android"] } });
  expect(renderToStaticMarkup(section)).not.toContain("/pulse");
});
