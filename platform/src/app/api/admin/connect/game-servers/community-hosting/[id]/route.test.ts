import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  find: vi.fn(), config: vi.fn(), adapter: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/requireAdmin", () => ({ requireAdminSession: async () => ({}) }));
vi.mock("@/lib/models/CommunityServer", () => ({ default: { findById: mocks.find } }));
vi.mock("@/lib/models/CommunityHostingConfig", () => ({ default: { findOne: mocks.config } }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: {
  findOne: () => ({ select: () => ({ lean: async () => ({ maxPlayers: 24 }) }) }),
} }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({ default: {
  findOne: () => ({ lean: async () => ({ gameSlug: "battlefield-1943", editionSlug: "reborn" }) }),
} }));
vi.mock("@/lib/serverControl/managedVps", () => ({ createManagedVpsAdapter: mocks.adapter }));

const id = "123456789abcdef012345678";
function run(action: string) {
  return POST(new Request("https://example.org/", { method: "POST", body: JSON.stringify({ action }) }), { params: Promise.resolve({ id }) });
}

describe("Community bot settings on manual actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.find.mockResolvedValue({ gameSlug: "battlefield-1943", editionSlug: "reborn", settings: { map: "wake", botFill: 1 }, save: vi.fn() });
    mocks.adapter.mockReturnValue({ start: async () => ({ status: "pending" }), restart: async () => ({ status: "pending" }) });
  });

  it.each([["start", 50, 6], ["restart", 0, 0], ["restart", 100, 11]] as const)("applies %s with %i percent and keeps the map", async (action, botFillPercent, botFill) => {
    mocks.config.mockReturnValue({ lean: async () => ({ maxPlayersPerServer: 12, botFillPercent }) });
    expect((await run(action)).status).toBe(200);
    expect(mocks.adapter).toHaveBeenCalledWith(expect.objectContaining({
      recipeSlug: "battlefield-1943-reborn", settings: { map: "wake", maxPlayers: 12, botFill },
    }));
  });

  it("does not restart occupied rooms to apply bots", async () => {
    mocks.find.mockResolvedValue({ runtimeState: "running", playerCount: 2 });
    expect((await run("restart")).status).toBe(409);
    expect(mocks.adapter).not.toHaveBeenCalled();
  });
});
