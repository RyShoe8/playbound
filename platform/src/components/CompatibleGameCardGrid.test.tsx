import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import { CompatibleMoreLikeThis } from "./CompatibleGameCardGrid";

const preference = vi.hoisted(() => ({ mode: "all", device: { type: "linux" } }));
vi.mock("@/hooks/useCompatibilityFilter", () => ({ useCompatibilityFilter: () => preference }));
vi.mock("@/hooks/useDiscoveryMode", () => ({ useDiscoveryMode: () => ({ mode: "ALL" }) }));
vi.mock("@/components/AccessTiersProvider", () => ({ useAccessTiers: () => ({}) }));
vi.mock("@/components/GameCard", () => ({ GameCard: ({ game }: { game: Game }) => <span>{game.slug}</span> }));
vi.mock("@/components/compatibility/useFilteredGames", async (load) => ({
  ...await load<typeof import("@/components/compatibility/useFilteredGames")>(),
  useHydratedDevice: () => true,
}));

it("keeps relevance order for All games and prioritizes native games for This machine", () => {
  const games = ["Windows", ...Array(6).fill("Linux")].map((platform, index) => ({
    slug: "game-" + index, platforms: [platform], reason: "",
  } as Game & { reason: string }));
  const render = () => renderToStaticMarkup(<CompatibleMoreLikeThis games={games} />).match(/game-\d/g);
  preference.mode = "all";
  expect(render()).toEqual(["game-0", "game-1", "game-2", "game-3", "game-4", "game-5"]);
  preference.mode = "compatible";
  expect(render()).toEqual(["game-1", "game-2", "game-3", "game-4", "game-5", "game-6"]);
});
