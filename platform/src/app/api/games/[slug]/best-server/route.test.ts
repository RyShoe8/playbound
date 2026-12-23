import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameServer } from "@/lib/servers/types";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ list: vi.fn(), game: vi.fn() }));
vi.mock("@/lib/servers/registry", () => ({ listServersForGame: mocks.list }));
vi.mock("@/lib/catalog", () => ({ getGame: mocks.game }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: async () => [] }));

const chicago = { countryCode: "US", lat: 41.88, lon: -87.63 };
const server: GameServer = { id: "1", name: "Friends & Co", port: 27960, host: "8.8.4.4",
  players: 3, maxPlayers: 4, protected: false, location: chicago, map: null, gameType: "ctf" };
function directory(...servers: GameServer[]) {
  mocks.list.mockResolvedValue({ supported: true, updatedAt: new Date().toISOString(), servers });
}
async function lookup(slug: string, query = "", geo = true) {
  const req = new Request("https://example.org/api/games/"+slug+"/best-server"+query, {
    headers: geo ? { "x-vercel-ip-latitude": "41.88", "x-vercel-ip-longitude": "-87.63" } : {},
  });
  const res = await GET(req, { params: Promise.resolve({ slug }) });
  return res.json();
}
describe("one-click server handoff", () => {
  beforeEach(() => { vi.clearAllMocks(); directory(server); });
  it("keeps a single fallback for older clients and marks only automatic website joins", async () => {
    const old = await lookup("openarena");
    expect(old.server.id).toBe("1");
    expect(old.candidates).toBeUndefined();
    expect(new URL(old.joinUrl).searchParams.get("autoPick")).toBe("1");
    expect(new URL(old.joinUrl).searchParams.get("name")).toBe(server.name);
    expect(mocks.game).not.toHaveBeenCalled();
    const other = await lookup("terraria", "?pulse=1");
    expect(other.candidates).toBeUndefined();
    expect(other.joinUrl).not.toContain("autoPick");
  });
  it("lets the launcher time a room whose geographic estimate is unavailable", async () => {
    const result = await lookup("openarena", "?pulse=1", false);
    expect(result.server).toBeNull();
    expect(result.candidates).toMatchObject([{ id: "1", latencyMs: null }]);
    const web = await lookup("openarena", "?handoff=launcher&edition=official", false);
    expect(web.joinUrl).toBe("playbound://join/openarena?autoPick=1&edition=official");
    expect(web.server).toBeNull();
  });
  it("preserves the requested OpenRA build, edition and mod through both paths", async () => {
    const room = { ...server, mod: "ca", acceptingPlayers: true, gameVersion: "release-20250330" };
    directory(room, { ...room, host: "8.8.8.8", id: "2", mod: "ra" });
    const result = await lookup("openra", "?pulse=1&edition=combined-arms&version=release-20250330");
    expect(result.candidates).toHaveLength(1);
    expect(result.server.mod).toBe("ca");
    expect(new URL(result.joinUrl).searchParams.get("edition")).toBe("combined-arms");
    expect(new URL(result.joinUrl).searchParams.get("gameMod")).toBe("ca");
    const other = await lookup("openra", "?pulse=1&edition=combined-arms&version=release-20240101");
    expect(other.candidates).toEqual([]);
    expect(other.server).toBeNull();
  });
  it("excludes hard-coded ET populations even as a fallback", async () => {
    const result = await lookup("wolfenstein-enemy-territory", "?pulse=1&edition=et-legacy");
    expect(result.server).toBeNull();
    expect(result.candidates).toEqual([]);
  });
  it("uses the shared OpenRA master without sending OpenHV to Red Alert", async () => {
    directory({ ...server, mod:"ra", acceptingPlayers:true },
      { ...server, id:"hv", host:"1.1.1.1", mod:"hv", acceptingPlayers:true });
    const result = await lookup("openhv", "?pulse=1");
    expect(mocks.list).toHaveBeenCalledWith("openra", []);
    expect(result.candidates.map((r: GameServer) => r.id)).toEqual(["hv"]);
  });
  it("does not cross over from TF2 community servers to a different Source mod", async () => {
    directory(server, { ...server, sourceType:"playbound_hosted", acceptingPlayers:true,
      populationCheckedAt:new Date().toISOString(), editionSlug:"open-fortress", host:"1.1.1.1", id:"of" });
    expect((await lookup("team-fortress-2","?pulse=1")).server.id).toBe("1");
    expect((await lookup("team-fortress-2","?pulse=1&edition=open-fortress")).server.id).toBe("of");
    expect((await lookup("team-fortress-2","?pulse=1&edition=other")).canDirectJoin).toBe(false);
  });
  it("preserves the edition and required pack on an ARMA fallback link", async () => {
    directory(server, { ...server, id:"fdf", mod:"fdf-mod-1.3", editionSlug:"fdfmod" });
    const result = await lookup("arma-cold-war-assault-remastered", "?pulse=1&edition=fdfmod");
    expect(result.candidates).toHaveLength(1);
    expect(new URL(result.joinUrl).searchParams.get("gameMod")).toBe("fdf-mod-1.3");
  });
});
