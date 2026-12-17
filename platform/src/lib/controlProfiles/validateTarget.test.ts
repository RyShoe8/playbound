import { beforeEach, expect, it, vi } from "vitest";
import { validateProfileTarget } from "./validateTarget";

const f = vi.hoisted(() => ({
  game: vi.fn(), edition: vi.fn(), resolve: vi.fn(),
}));
vi.mock("@/lib/models/CatalogGame", () => ({
  default: { exists: f.game, findOne: () => ({ lean: async () => ({ slug: "diablo-hellfire" }) }) },
}));
vi.mock("@/lib/models/Edition", () => ({ default: { exists: f.edition } }));
vi.mock("@/lib/catalog", () => ({ toGame: (doc: unknown) => doc }));
vi.mock("@/lib/editions", () => ({ getEditionBySlug: f.resolve }));

beforeEach(() => {
  vi.clearAllMocks();
  f.game.mockResolvedValue(true);
  f.edition.mockResolvedValue(false);
  f.resolve.mockResolvedValue({ slug: "official", virtual: true });
});

it("accepts a synthetic Official only when the catalog actually supplies it", async () => {
  expect(await validateProfileTarget("diablo-hellfire", "official")).toBeNull();
  expect(f.resolve).toHaveBeenCalledWith({ slug: "diablo-hellfire" }, "official");
  f.resolve.mockResolvedValue(undefined);
  expect(await validateProfileTarget("demo", "official")).toMatch(/Edition slug/);
});

it("keeps rejecting unrelated editions and missing games", async () => {
  expect(await validateProfileTarget("diablo-hellfire", "typo")).toMatch(/Edition slug/);
  f.game.mockResolvedValue(false);
  expect(await validateProfileTarget("missing", "official")).toMatch(/Game slug/);
  expect(f.resolve).not.toHaveBeenCalled();
});
