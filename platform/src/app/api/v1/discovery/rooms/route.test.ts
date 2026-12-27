import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { find, findOne } = vi.hoisted(() => ({ find: vi.fn(), findOne: vi.fn() }));
vi.mock("@/lib/db",()=>({default:async()=>undefined}));
vi.mock("@/lib/access/discover",()=>({listDiscoverableGames:async()=>[
  {slug:"openra",title:"OpenRA",status:"published"},
  {slug:"mindustry",title:"Preview",status:"testing"},
  {slug:"luanti",title:"Hidden",playboundSupported:false},
]}));
vi.mock("@/lib/multiplayer/partyEditions.server",()=>({partyEditionsForGames:async()=>new Map([
  ["openra",[{slug:"private",visibility:"hidden",status:"active"}]],
])}));
vi.mock("@/lib/models/ServerListSnapshot",()=>({default:{find, findOne}}));
afterEach(()=>vi.unstubAllEnvs());

it("isolates rollout switches, filters before counting, and never leaks the raw directory",async()=>{
  const row={id:"feed:1",name:"Example",host:"not-disclosed.example",port:1234,players:2,maxPlayers:4};
  const snapshots = ["openra", "mindustry", "luanti"].map(slug => ({
    slug, okAt: new Date(), servers: [row, {...row, id:"hidden", editionSlug:"private",port:2345}],
  }));
  find.mockReturnValue({ select: () => ({ lean: async () => snapshots }) });
  findOne.mockImplementation(({ slug }) => ({ lean: async () => snapshots.find(s => s.slug === slug) }));
  const request=(query="")=>GET(new Request("https://test/api/v1/discovery/rooms"+query));
  vi.stubEnv("PLAYBOUND_ROOMS_READ","0");
  vi.stubEnv("PLAYBOUND_ROOMS_WEB","1");
  vi.stubEnv("PLAYBOUND_ROOMS_LAUNCHER","0");
  expect((await request()).status).toBe(404);
  vi.stubEnv("PLAYBOUND_ROOMS_READ","1");
  expect((await request("?client=launcher")).status).toBe(404);
  expect((await request("?game=mindustry")).status).toBe(404);
  expect((await request("?cursor=invalid")).status).toBe(400);
  expect(find).not.toHaveBeenCalled();
  expect(findOne).not.toHaveBeenCalled();
  const response=await request();
  expect(findOne).toHaveBeenCalledExactlyOnceWith({ slug: "openra" });
  expect(find).not.toHaveBeenCalled();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const data=await response.json();
  expect(data).toMatchObject({total:1,sources:{fresh:1,stale:0,unavailable:0}});
  expect(JSON.stringify(data)).not.toContain(row.host);
  vi.stubEnv("PLAYBOUND_ROOMS_DISABLED_PROVIDERS","openra");
  expect((await (await request()).json()).total).toBe(0);
});
