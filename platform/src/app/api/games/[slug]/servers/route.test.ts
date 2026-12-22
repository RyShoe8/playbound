import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ list: vi.fn(), provider: vi.fn(), single: vi.fn(), dedicated: vi.fn() }));
vi.mock("@/lib/catalog", () => ({ getGame: async (slug: string) => ({ slug, title: slug, launchMethods: ["install"] }) }));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: async () => false }));
vi.mock("@/lib/integrations/overlayLoader", () => ({ ensureCatalogIntegrations: async () => {} }));
vi.mock("@/lib/servers/registry", () => ({ hasServerProvider: m.provider, isSingleMasterGame: m.single, listServersForGame: m.list }));
vi.mock("@/lib/servers/dedicatedGames", () => ({ loadDedicatedServerSlugs: m.dedicated }));
import { GET } from "./route";

const get = async (slug: string) => (await GET(new Request("https://x.test"), { params: Promise.resolve({ slug }) })).json();
const hosted = { id: "playbound:1", sourceType: "playbound_hosted" };
beforeEach(() => {
  m.provider.mockReturnValue(false);
  m.single.mockReturnValue(false);
  m.dedicated.mockResolvedValue(new Set(["g"]));
});

it("returns hosted rooms for a dedicated game with no public list", async () => {
  m.list.mockResolvedValue({ supported: true, servers: [hosted], updatedAt: "now" });
  expect(await get("g")).toMatchObject({ supported: true, servers: [hosted] });
});

it("reports an empty list, not unsupported, when nothing is running", async () => {
  m.list.mockResolvedValue({ supported: false, servers: [], updatedAt: "1970-01-01T00:00:00.000Z" });
  const body = await get("g");
  expect(body).toMatchObject({ supported: true, servers: [] });
  expect(body.updatedAt).not.toMatch(/^1970/);
});

it("drops a single global lobby but keeps hosted rooms", async () => {
  m.single.mockReturnValue(true);
  m.list.mockResolvedValue({ supported: true, servers: [hosted, { id: "lobby" }], updatedAt: "now" });
  expect((await get("g")).servers).toEqual([hosted]);
});

it("stays unsupported for a game without dedicated servers", async () => {
  m.dedicated.mockResolvedValue(new Set());
  expect(await get("other")).toMatchObject({ supported: false, servers: [] });
});
