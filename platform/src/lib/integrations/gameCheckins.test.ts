import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  createIndex: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(),
  countDocuments: vi.fn().mockResolvedValue(2), findOne: vi.fn(),
  game: vi.fn().mockResolvedValue({status:"published"}), user: vi.fn().mockResolvedValue({id:"player",includeTesting:false}),
  rate: vi.fn().mockResolvedValue({ok:true}),
}));
vi.mock("@/lib/db", () => ({default: async () => ({connection:{collection:()=>db}})}));
vi.mock("@/lib/models/CatalogGame", () => ({default:{findOne: () => ({select: () => ({lean: db.game})})}}));
vi.mock("@/lib/presenceAuth", () => ({getPresenceViewer: db.user}));
vi.mock("@/lib/discussion/rateLimit", () => ({checkRateLimit: db.rate}));
import { GET, POST } from "@/app/api/games/[slug]/checkin/route";

const origin = "https://playbound.club";
const context = (slug = "wild-rift") => ({params: Promise.resolve({slug})});
const post = (action: string, from = origin) => new Request(origin, {
  method:"POST", headers: {origin:from, "content-type":"application/json"}, body:JSON.stringify({action}),
});
beforeEach(() => vi.clearAllMocks());
it("does not count a page visit, exposes no identities and filters expired rows immediately", async () => {
  db.user.mockResolvedValueOnce(null);
  const response = await GET(new Request(origin), context());
  expect(await response.json()).toEqual({count:2, signedIn:false, until:null});
  expect(db.countDocuments).toHaveBeenCalledWith({slug:"wild-rift", expiresAt:{$gt:expect.any(Date)}});
  expect(db.updateOne).not.toHaveBeenCalled();
  expect(db.findOne).not.toHaveBeenCalled();
});
it("refuses anonymous, cross-origin, invalid, throttled and non-public starts", async () => {
  db.user.mockResolvedValueOnce(null);
  expect((await POST(post("start"), context())).status).toBe(401);
  expect((await POST(post("start","https://example.org"), context())).status).toBe(403);
  expect((await POST(post("start"), context("other"))).status).toBe(404);
  expect((await POST(post("unknown"), context())).status).toBe(400);
  db.game.mockResolvedValueOnce(null);
  expect((await POST(post("start"), context())).status).toBe(404);
  db.rate.mockResolvedValueOnce({ok:false});
  expect((await POST(post("start"), context())).status).toBe(429);
  expect(db.updateOne).not.toHaveBeenCalled();
});
it("keeps one entry per account and an old tab can only stop its own game", async () => {
  const slug = "pokemon-dawn-of-darkness";
  const result = await POST(post("start"), context(slug));
  expect(result.status).toBe(200);
  expect(db.updateOne.mock.calls[0][1].$set.slug).toBe(slug);
  expect(db.countDocuments.mock.calls[0][0].slug).toBe(slug);
  expect(db.createIndex).toHaveBeenCalledWith({expiresAt:1},{expireAfterSeconds:0});
  const [selector, update] = db.updateOne.mock.calls[0];
  expect(selector).toEqual({_id:"player"});
  expect(update.$set.expiresAt.getTime() - db.countDocuments.mock.calls[0][0].expiresAt.$gt.getTime()).toBe(900000);
  await POST(post("stop"), context("pixreveal"));
  expect(db.deleteOne).toHaveBeenCalledWith({_id:"player", slug:"pixreveal"});
});
it.each(["bigboard-games", "hytale", "path-of-titans", "cossacks-anthology", "motocross-madness-2"])(
  "records only explicit, expiring sessions for %s", async slug => {
    expect((await GET(new Request(origin), context(slug))).status).toBe(200);
    expect(db.updateOne).not.toHaveBeenCalled();
    expect((await POST(post("start"), context(slug))).status).toBe(200);
    expect(db.updateOne.mock.calls[0][1].$set).toMatchObject({slug, expiresAt: expect.any(Date)});
    expect(db.countDocuments).toHaveBeenLastCalledWith({slug, expiresAt: {$gt: expect.any(Date)}});
  },
);
it.each(["battle-drones", "bigboard", "property-rush", "zeldamon", "steel-legions", "pre-fortress-2"])("supports private check-ins for %s", async slug => {
  db.game.mockResolvedValue({status:["steel-legions","pre-fortress-2"].includes(slug) ? "testing" : "ready"});
  db.user.mockResolvedValue({id:"player",includeTesting:true});
  expect((await POST(post("start"), context(slug))).status).toBe(200);
  expect(db.updateOne.mock.calls[0][1].$set.slug).toBe(`preview:${slug}`);
  db.user.mockResolvedValue({id:"player",includeTesting:false});
});
it.each(["ready","testing"])("isolates %s activity and blocks both reads and writes without tester access", async status => {
  const c = context("battle-drones");
  db.game.mockResolvedValue({status});
  expect((await GET(new Request(origin), c)).status).toBe(404);
  expect((await POST(post("start"), c)).status).toBe(404);
  expect(db.updateOne).not.toHaveBeenCalled();
  expect(db.countDocuments).not.toHaveBeenCalled();
  db.user.mockResolvedValue({id:"player",includeTesting:true});
  const preview = await POST(post("start"), c);
  expect(await preview.json()).toMatchObject({preview:true});
  expect(db.updateOne.mock.calls[0][0]).toEqual({_id:"preview:player"});
  expect(db.updateOne.mock.calls[0][1].$set.slug).toBe("preview:battle-drones");
  expect(db.countDocuments.mock.calls[0][0].slug).toBe("preview:battle-drones");
  await POST(post("stop"), c);
  expect(db.deleteOne).toHaveBeenCalledWith({_id:"preview:player",slug:"preview:battle-drones"});
  db.game.mockResolvedValue({status:"published"});
  await GET(new Request(origin), c);
  expect(db.countDocuments.mock.calls.at(-1)?.[0].slug).toBe("battle-drones");
  db.user.mockResolvedValue({id:"player",includeTesting:false});
});
it.each([
  ["watchlist", "monster-hunter-frontier"], ["watchlist", "frontline-zero"],
  ["draft", "frontline-zero"], ["playtest", "frontline-zero"],
  ["playtest", "formula-max"], ["playtest", "valor-mmo"],
])("isolates %s admin sessions for %s from testers and release counts", async (status, slug) => {
  const target = context(slug);
  const url = origin + `/api/games/${slug}/checkin?scope=admin`;
  const start = () => new Request(url,{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({action:"start"})});
  const admin = { id:"admin1", adminSession:true, includeTesting:true };
  db.game.mockResolvedValue({status});
  db.user.mockResolvedValueOnce({id:"tester",includeTesting:true});
  expect((await POST(start(),target)).status).toBe(404);
  db.user.mockResolvedValueOnce(admin);
  expect((await POST(post("start"),target)).status).toBe(404);
  db.user.mockResolvedValueOnce(admin);
  expect((await GET(new Request(url),target)).status).toBe(200);
  expect(db.updateOne).not.toHaveBeenCalled();
  db.user.mockResolvedValueOnce(admin);
  expect((await POST(start(),target)).status).toBe(200);
  expect(db.updateOne).toHaveBeenCalledWith({_id:"admin:admin1"},{$set:expect.objectContaining({slug:`admin:${slug}`})},{upsert:true});
  db.game.mockResolvedValue({status:"published"});
  db.user.mockResolvedValueOnce(admin);
  expect((await POST(start(),target)).status).toBe(404);
  expect(db.updateOne).toHaveBeenCalledTimes(1);
  await GET(new Request(origin),target);
  expect(db.countDocuments.mock.calls.at(-1)?.[0].slug).toBe(slug);
});

it.each(["watchlist","playtest","draft"])("keeps %s inaccessible even to testers", async status => {
  db.game.mockResolvedValueOnce({status});
  db.user.mockResolvedValueOnce({id:"player",includeTesting:true});
  expect((await POST(post("start"), context("battle-drones"))).status).toBe(404);
  expect(db.updateOne).not.toHaveBeenCalled();
});
